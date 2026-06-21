import {
	TranscriptionSession,
	type TranscriptionSnapshot,
	transcriptWithPartial,
} from "@unison/client-core";
import type { TranscriptSegment } from "@unison/contracts";
import {
	type AudioStreamBuffer,
	requestRecordingPermissionsAsync,
	setAudioModeAsync,
	useAudioStream,
} from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSharedValue } from "react-native-reanimated";

import { getRealtimeTranscriptionToken } from "../../lib/api";
import { useAuth } from "../auth/auth-context";
import { clampRecordingDuration } from "./capture";

export type TranscriptionState = "error" | "idle" | "recording" | "starting" | "stopping";

/** Connection health for the recording surface: `live` is the normal state,
 * `reconnecting` means the provider socket dropped and the engine is replaying
 * the buffered tail, `catching_up` means sends are backlogged. The mic keeps
 * capturing through all three. */
export type TranscriptionLink = "catching_up" | "live" | "reconnecting";

export type TranscriptionResult = {
	durationMs: number;
	/** True when audio provably never reached the transcriber (network gap or
	 * drain ceiling) — the capture layer schedules a batch repair from the
	 * local audio cache. */
	incomplete: boolean;
	segments: TranscriptSegment[];
	transcript: string;
};

const SAMPLE_RATE = 16_000;
// Raw speech RMS sits low (~0.02–0.15); lift it into a usable 0–1 range that
// drives the listening animation. Buffers arrive ~15×/s, so these smoothing
// factors are per-buffer: attack near-instant (one buffer puts the wave at
// ~85% of a syllable's level — anything slower reads as lag against the
// voice), decay fast enough that the gap between words visibly falls back
// (~3 buffers ≈ 200ms to settle) without strobing.
const AUDIO_LEVEL_GAIN = 6;
const AUDIO_LEVEL_ATTACK = 0.85;
const AUDIO_LEVEL_DECAY = 0.3;

// RMS amplitude of an int16 PCM buffer, normalized to ~0–1.
function bufferLevel(data: ArrayBuffer): number {
	const samples = new Int16Array(data);

	if (samples.length === 0) {
		return 0;
	}

	let sumSquares = 0;

	for (let index = 0; index < samples.length; index += 1) {
		const sample = (samples[index] ?? 0) / 32_768;
		sumSquares += sample * sample;
	}

	return Math.min(1, Math.sqrt(sumSquares / samples.length) * AUDIO_LEVEL_GAIN);
}

function linkFromSnapshot(snapshot: TranscriptionSnapshot | null): TranscriptionLink {
	if (snapshot?.state === "reconnecting") {
		return "reconnecting";
	}

	return snapshot?.lagging ? "catching_up" : "live";
}

/** The shared recording engine glue: microphone permission, the expo-audio
 * stream, and a client-core TranscriptionSession (which owns the ElevenLabs
 * socket, reconnects, and the stop-drain protocol). Both the Home "capture a
 * thought" flow and the composer's dictation build on this — capture
 * additionally tees raw PCM into the on-device safety cache via `onChunk`. */
export function useRealtimeTranscription(options: { onChunk?: (pcm16: ArrayBuffer) => void } = {}) {
	const { session: authSession } = useAuth();
	const [state, setState] = useState<TranscriptionState>("idle");
	const [snapshot, setSnapshot] = useState<TranscriptionSnapshot | null>(null);
	const [elapsedMs, setElapsedMs] = useState(0);
	const [error, setError] = useState<string | null>(null);
	// Live mic amplitude (0–1), driven off the raw PCM buffers. A SharedValue so
	// the listening animation can react per-frame without re-rendering React.
	const level = useSharedValue(0);

	const engineRef = useRef<TranscriptionSession | null>(null);
	const unsubscribeRef = useRef<(() => void) | null>(null);
	const startedAtRef = useRef<number | null>(null);
	const onChunkRef = useRef(options.onChunk);

	onChunkRef.current = options.onChunk;

	const handleBuffer = useCallback(
		(buffer: AudioStreamBuffer) => {
			engineRef.current?.pushAudio(buffer.data);
			onChunkRef.current?.(buffer.data);

			const target = bufferLevel(buffer.data);
			const smoothing = target > level.value ? AUDIO_LEVEL_ATTACK : AUDIO_LEVEL_DECAY;
			level.value += (target - level.value) * smoothing;
		},
		[level],
	);
	const audioStream = useAudioStream({
		channels: 1,
		encoding: "int16",
		onBuffer: handleBuffer,
		sampleRate: SAMPLE_RATE,
	});

	useEffect(() => {
		if (state !== "recording" || !startedAtRef.current) {
			return;
		}

		const id = setInterval(() => {
			setElapsedMs(clampRecordingDuration(Date.now() - (startedAtRef.current ?? Date.now())));
		}, 250);

		return () => clearInterval(id);
	}, [state]);

	// Stopping a stream that never started (the start() error path) — or a stale
	// handle after a hot reload — throws NativeSharedObjectNotFound from the
	// native module. There's nothing to stop in those cases, so swallow it.
	const stopStream = useCallback(() => {
		try {
			audioStream.stream.stop();
		} catch {
			// no active native stream to stop
		}
	}, [audioStream.stream]);

	const teardownEngine = useCallback(() => {
		unsubscribeRef.current?.();
		unsubscribeRef.current = null;
		engineRef.current = null;
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: unmount-only cleanup; the stream handle is stable
	useEffect(() => {
		return () => {
			unsubscribeRef.current?.();
			engineRef.current?.cancel();
			engineRef.current = null;

			try {
				audioStream.stream.stop();
			} catch {
				// no active native stream to stop
			}
		};
	}, []);

	const start = useCallback(async () => {
		if (!authSession) {
			throw new Error("You need to be signed in to record.");
		}

		setState("starting");
		setError(null);
		setSnapshot(null);
		setElapsedMs(0);
		level.value = 0;

		const accessToken = authSession.access_token;
		const engine = new TranscriptionSession({
			mintToken: () => getRealtimeTranscriptionToken(accessToken),
		});

		try {
			const permission = await requestRecordingPermissionsAsync();

			if (!permission.granted) {
				throw new Error("Microphone permission is required.");
			}

			await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });

			engineRef.current = engine;
			unsubscribeRef.current = engine.subscribe((next) => {
				setSnapshot(next);

				if (next.error && (next.error.fatal || next.state === "error")) {
					setError(next.error.message);
				}
				if (next.state === "error") {
					setState("error");
				}
			});

			await engine.start();
			startedAtRef.current = Date.now();
			await audioStream.stream.start();
			setState("recording");
		} catch (startError) {
			engine.cancel();
			teardownEngine();
			stopStream();
			level.value = 0;
			await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
			setState("error");
			setError(startError instanceof Error ? startError.message : String(startError));
			throw startError;
		}
	}, [audioStream.stream, authSession, level, stopStream, teardownEngine]);

	/** Stop the mic, then wait for the engine to flush everything the provider
	 * still owes us (commit + quiescence, bounded by the drain ceiling). Live
	 * text keeps streaming into the snapshot while this settles. */
	const stop = useCallback(async (): Promise<TranscriptionResult> => {
		const engine = engineRef.current;

		setState("stopping");
		stopStream();
		level.value = 0;

		const result = engine
			? await engine.stop()
			: { durationMs: 0, gaps: [], incomplete: false, segments: [], transcript: "" };

		teardownEngine();
		await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);

		const durationMs = startedAtRef.current
			? clampRecordingDuration(Date.now() - startedAtRef.current)
			: clampRecordingDuration(result.durationMs);

		startedAtRef.current = null;
		setState("idle");

		return {
			durationMs,
			incomplete: result.incomplete,
			segments: result.segments,
			transcript: result.transcript.trim(),
		};
	}, [level, stopStream, teardownEngine]);

	const cancel = useCallback(async () => {
		engineRef.current?.cancel();
		teardownEngine();
		stopStream();
		level.value = 0;
		await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
		startedAtRef.current = null;
		setState("idle");
		setSnapshot(null);
		setElapsedMs(0);
		setError(null);
	}, [level, stopStream, teardownEngine]);

	return {
		cancel,
		elapsedMs,
		error,
		level,
		link: linkFromSnapshot(snapshot),
		partial: snapshot?.partial ?? "",
		segments: snapshot?.segments ?? [],
		start,
		state,
		stop,
		transcript: snapshot ? transcriptWithPartial(snapshot.committedText, snapshot.partial) : "",
	};
}
