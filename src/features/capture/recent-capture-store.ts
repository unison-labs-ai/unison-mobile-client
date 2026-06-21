import { useSyncExternalStore } from "react";

// The seam between "the capture sheet finalized" and "the capture's session
// row exists on Home". A finalize records its capture here; Home renders a
// placeholder live card from this store until the session (thread.created with
// a matching captureId) takes over, then drops it (capture.md §4).
//
// Module-level on purpose: the sheet unmounts immediately after finalize, so
// the state must outlive it. Not persisted — a cold start re-derives everything
// from the server (and the offline queue covers the not-yet-submitted case).

export type RecentCapture = {
	captureId: string | null;
	clientCaptureId: string;
	finalizedAt: number;
	preview: string;
	status: "queued" | "submitted";
};

// Drop placeholders the server never matched after this long — at that point
// the session list is the truth and a stuck card would be a lie.
const RECENT_CAPTURE_TTL_MS = 10 * 60_000;

let recentCaptures: RecentCapture[] = [];
const listeners = new Set<() => void>();

function emit() {
	for (const listener of listeners) {
		listener();
	}
}

function prune(now: number) {
	const next = recentCaptures.filter((item) => now - item.finalizedAt < RECENT_CAPTURE_TTL_MS);

	if (next.length !== recentCaptures.length) {
		recentCaptures = next;
	}
}

export function recordRecentCapture(capture: RecentCapture): void {
	prune(Date.now());
	recentCaptures = [
		...recentCaptures.filter((item) => item.clientCaptureId !== capture.clientCaptureId),
		capture,
	];
	emit();
}

export function resolveRecentCapture(clientCaptureId: string): void {
	recentCaptures = recentCaptures.filter((item) => item.clientCaptureId !== clientCaptureId);
	emit();
}

// Drop every placeholder whose capture id now has a session row.
export function resolveMatchedCaptures(captureIdsWithSessions: Set<string>): void {
	const next = recentCaptures.filter(
		(item) => !(item.captureId && captureIdsWithSessions.has(item.captureId)),
	);

	if (next.length !== recentCaptures.length) {
		recentCaptures = next;
		emit();
	}
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);

	return () => listeners.delete(listener);
}

function getSnapshot(): RecentCapture[] {
	return recentCaptures;
}

export function useRecentCaptures(): RecentCapture[] {
	return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
