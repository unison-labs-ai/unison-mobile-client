import type { CaptureMode, TranscriptSegment } from "@unison/contracts";

import { appStorage } from "../../lib/storage";

// Local pending queue for captures whose finalize submission did not reach the
// API (offline or poor connectivity). The committed transcript is the capture
// source in the realtime MVP, so persisting the finalize payload locally keeps
// the thought safe until it can be retried. See SPEC §20.1/§20.2 and the
// Phase 6 "keep local pending capture if network is unavailable" requirement.
const PENDING_CAPTURES_KEY = "unison.pending-captures.v1";
const MAX_PENDING_CAPTURES = 25;
export const MAX_PENDING_CAPTURE_RETRIES = 5;

export type PendingCapture = {
	captureId: string | null;
	clientCaptureId: string;
	createdAt: string;
	durationMs: number;
	languageHint: string | null;
	metadata: Record<string, unknown>;
	mode: CaptureMode;
	retryCount: number;
	segments: TranscriptSegment[];
	timezone: string | null;
	transcript: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizePending(value: unknown): PendingCapture | null {
	if (!isRecord(value)) {
		return null;
	}

	const clientCaptureId =
		typeof value.clientCaptureId === "string" && value.clientCaptureId.length > 0
			? value.clientCaptureId
			: null;
	const transcript =
		typeof value.transcript === "string" && value.transcript.trim().length > 0
			? value.transcript
			: null;

	if (!clientCaptureId || !transcript) {
		return null;
	}

	return {
		captureId: typeof value.captureId === "string" ? value.captureId : null,
		clientCaptureId,
		createdAt: typeof value.createdAt === "string" ? value.createdAt : new Date(0).toISOString(),
		durationMs: typeof value.durationMs === "number" ? value.durationMs : 0,
		languageHint: typeof value.languageHint === "string" ? value.languageHint : null,
		metadata: isRecord(value.metadata) ? value.metadata : {},
		mode: value.mode === "locked" || value.mode === "text" ? value.mode : "press_hold",
		retryCount: typeof value.retryCount === "number" ? value.retryCount : 0,
		segments: Array.isArray(value.segments) ? (value.segments as TranscriptSegment[]) : [],
		timezone: typeof value.timezone === "string" ? value.timezone : null,
		transcript,
	};
}

export async function loadPendingCaptures(): Promise<PendingCapture[]> {
	const raw = await appStorage.getItem(PENDING_CAPTURES_KEY);

	if (!raw) {
		return [];
	}

	try {
		const parsed = JSON.parse(raw) as unknown;

		return Array.isArray(parsed)
			? parsed.map(normalizePending).filter((item): item is PendingCapture => item !== null)
			: [];
	} catch {
		return [];
	}
}

async function writePendingCaptures(captures: PendingCapture[]): Promise<void> {
	if (captures.length === 0) {
		await appStorage.removeItem(PENDING_CAPTURES_KEY);
		return;
	}

	await appStorage.setItem(
		PENDING_CAPTURES_KEY,
		JSON.stringify(captures.slice(-MAX_PENDING_CAPTURES)),
	);
}

export async function savePendingCapture(capture: PendingCapture): Promise<PendingCapture[]> {
	const existing = await loadPendingCaptures();
	const next = [
		...existing.filter((item) => item.clientCaptureId !== capture.clientCaptureId),
		capture,
	];

	await writePendingCaptures(next);

	return next;
}

export async function removePendingCapture(clientCaptureId: string): Promise<PendingCapture[]> {
	const existing = await loadPendingCaptures();
	const next = existing.filter((item) => item.clientCaptureId !== clientCaptureId);

	await writePendingCaptures(next);

	return next;
}
