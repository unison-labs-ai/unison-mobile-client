import { MAX_CAPTURE_DURATION_MS, type TranscriptSegment } from "@unison/contracts";
import * as Crypto from "expo-crypto";

/** Hands-free recordings auto-finalize at the contract ceiling (90 minutes —
 * shared with the API schema and the DB CHECK constraint). */
export const MAX_LOCKED_RECORDING_MS = MAX_CAPTURE_DURATION_MS;

export function createClientCaptureId(): string {
	return `mobile-${Crypto.randomUUID()}`;
}

export function formatElapsed(ms: number): string {
	const totalSeconds = Math.max(0, Math.floor(ms / 1000));
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;

	if (hours > 0) {
		return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
	}

	return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function clampRecordingDuration(ms: number): number {
	return Math.min(Math.max(0, ms), MAX_LOCKED_RECORDING_MS);
}

export function segmentFromText(index: number, text: string, elapsedMs: number): TranscriptSegment {
	return {
		endMs: elapsedMs,
		index,
		isFinal: true,
		metadata: { source: "manual_fallback" },
		startMs: Math.max(0, elapsedMs - 1000),
		text,
	};
}
