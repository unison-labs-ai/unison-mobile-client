import { Directory, File, Paths } from "expo-file-system";

/** On-device safety cache for capture audio.
 *
 * While a capture streams to the realtime transcriber, the same 16kHz mono
 * PCM16 chunks are teed into sequential part files here. The cache exists for
 * one consumer and is deleted the moment it can no longer be needed:
 *
 * - REPAIR: the realtime transcript came back incomplete (network gap, drain
 *   ceiling) → the audio is uploaded and the worker recovers the missing words
 *   with a batch re-pass. A complete transcript keeps nothing.
 *
 * This is "temporarily cached audio", not audio storage: retention is bounded
 * (see audio-retention.ts) and nothing is uploaded for a complete transcript.
 *
 * Parts are raw PCM (no WAV header) so they can be concatenated server-side;
 * 60s of audio per part ≈ 1.92MB.
 */

export const CAPTURE_AUDIO_PART_MS = 60_000;
const BYTES_PER_MS = 32; // 16kHz mono PCM16
const PART_BYTES = CAPTURE_AUDIO_PART_MS * BYTES_PER_MS;

export type CaptureAudioPart = {
	byteSize: number;
	index: number;
};

export type CaptureAudioManifest = {
	parts: CaptureAudioPart[];
	sampleRate: 16_000;
	totalBytes: number;
};

function cacheRoot(): Directory {
	return new Directory(Paths.document, "capture-audio");
}

export function captureAudioDirectory(clientCaptureId: string): Directory {
	return new Directory(cacheRoot(), clientCaptureId);
}

export function captureAudioPartFile(clientCaptureId: string, index: number): File {
	return new File(
		captureAudioDirectory(clientCaptureId),
		`part-${String(index).padStart(5, "0")}.pcm`,
	);
}

function manifestFile(clientCaptureId: string): File {
	return new File(captureAudioDirectory(clientCaptureId), "manifest.json");
}

export type CaptureAudioCache = {
	append(pcm16: ArrayBuffer): void;
	discard(): Promise<void>;
	finalize(): Promise<CaptureAudioManifest | null>;
};

/** Buffers chunks in memory and flushes one part file per CAPTURE_AUDIO_PART_MS
 * of audio. Writes are chained so part files land in order; failures disable
 * the cache for the rest of the recording (the capture itself is unaffected —
 * it just loses its repair safety net). */
export function createCaptureAudioCache(clientCaptureId: string): CaptureAudioCache {
	const parts: CaptureAudioPart[] = [];
	let buffered: Uint8Array[] = [];
	let bufferedBytes = 0;
	let broken = false;
	let writeChain: Promise<void> = Promise.resolve();

	function flushPart(): void {
		if (bufferedBytes === 0 || broken) {
			return;
		}

		const payload = new Uint8Array(bufferedBytes);
		let offset = 0;

		for (const piece of buffered) {
			payload.set(piece, offset);
			offset += piece.byteLength;
		}

		buffered = [];
		bufferedBytes = 0;

		const index = parts.length;

		parts.push({ byteSize: payload.byteLength, index });
		writeChain = writeChain.then(() => {
			try {
				if (index === 0) {
					captureAudioDirectory(clientCaptureId).create({
						idempotent: true,
						intermediates: true,
					});
				}
				captureAudioPartFile(clientCaptureId, index).write(payload);
			} catch {
				broken = true;
			}
		});
	}

	return {
		append(pcm16) {
			if (broken || pcm16.byteLength === 0) {
				return;
			}

			buffered.push(new Uint8Array(pcm16.slice(0)));
			bufferedBytes += pcm16.byteLength;

			if (bufferedBytes >= PART_BYTES) {
				flushPart();
			}
		},
		async discard() {
			broken = true;
			await writeChain;
			await discardCaptureAudio(clientCaptureId);
		},
		async finalize() {
			flushPart();
			await writeChain;

			if (broken || parts.length === 0) {
				await discardCaptureAudio(clientCaptureId);
				return null;
			}

			const manifest: CaptureAudioManifest = {
				parts,
				sampleRate: 16_000,
				totalBytes: parts.reduce((total, part) => total + part.byteSize, 0),
			};

			try {
				manifestFile(clientCaptureId).write(JSON.stringify(manifest));
			} catch {
				await discardCaptureAudio(clientCaptureId);
				return null;
			}

			return manifest;
		},
	};
}

export function readCaptureAudioManifest(clientCaptureId: string): CaptureAudioManifest | null {
	try {
		const file = manifestFile(clientCaptureId);

		if (!file.exists) {
			return null;
		}

		const parsed = JSON.parse(file.textSync()) as CaptureAudioManifest;

		return Array.isArray(parsed.parts) && parsed.parts.length > 0 ? parsed : null;
	} catch {
		return null;
	}
}

export async function discardCaptureAudio(clientCaptureId: string): Promise<void> {
	try {
		const directory = captureAudioDirectory(clientCaptureId);

		if (directory.exists) {
			directory.delete();
		}
	} catch {
		// Best effort; the retention sweeper retries and the OS can reclaim.
	}
}
