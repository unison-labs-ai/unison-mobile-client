import { useEffect, useRef } from "react";
import { AppState } from "react-native";

import { finishAudioCapture, MobileApiError, submitCaptureTranscript } from "../../lib/api";
import { queryClient } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import { useAuth } from "../auth/auth-context";
import { useConnectionStatus } from "../events/global-event-context";
import { attachAudioRetentionCaptureId } from "./audio-retention";
import {
	loadPendingCaptures,
	MAX_PENDING_CAPTURE_RETRIES,
	type PendingCapture,
	removePendingCapture,
	savePendingCapture,
} from "./pending-captures";
import { resolveRecentCapture } from "./recent-capture-store";

// The flush half of the offline capture queue ("no capture is lost",
// capture.md §3): retry queued finalizes on launch, on foreground, and when
// the event stream reconnects. One attempt per capture per trigger; captures
// that keep failing are dropped after MAX_PENDING_CAPTURE_RETRIES.
export function usePendingCaptureFlush() {
	const { session } = useAuth();
	const status = useConnectionStatus();
	const flushingRef = useRef(false);

	const token = session?.access_token ?? null;

	useEffect(() => {
		if (!token || status !== "connected") {
			return;
		}

		async function submitPending(pending: PendingCapture, accessToken: string) {
			const request = {
				durationMs: pending.durationMs,
				languageHint: pending.languageHint ?? undefined,
				metadata: pending.metadata,
				mode: pending.mode,
				segments: pending.segments,
				timezone: pending.timezone ?? undefined,
				transcript: pending.transcript,
			};

			const capture = pending.captureId
				? await finishAudioCapture({
						captureId: pending.captureId,
						request: { ...request, clientCaptureId: pending.clientCaptureId },
						token: accessToken,
					})
				: await submitCaptureTranscript(accessToken, {
						...request,
						clientCaptureId: pending.clientCaptureId,
					});

			// Cached audio for this capture (audio-retention.ts) can now resolve.
			await attachAudioRetentionCaptureId(pending.clientCaptureId, capture.id).catch(
				() => undefined,
			);
		}

		async function flush() {
			if (flushingRef.current || !token) {
				return;
			}

			flushingRef.current = true;

			try {
				const pendings = await loadPendingCaptures();

				for (const pending of pendings) {
					try {
						await submitPending(pending, token);
						await removePendingCapture(pending.clientCaptureId);
						resolveRecentCapture(pending.clientCaptureId);
						void queryClient.invalidateQueries({ queryKey: queryKeys.threads });
						void queryClient.invalidateQueries({ queryKey: queryKeys.captures });
					} catch (caught) {
						// A conflict means an earlier attempt actually landed — clean up.
						if (caught instanceof MobileApiError && caught.status === 409) {
							await removePendingCapture(pending.clientCaptureId);
							resolveRecentCapture(pending.clientCaptureId);
							continue;
						}

						const retryCount = pending.retryCount + 1;

						if (retryCount >= MAX_PENDING_CAPTURE_RETRIES) {
							await removePendingCapture(pending.clientCaptureId);
							resolveRecentCapture(pending.clientCaptureId);
						} else {
							await savePendingCapture({ ...pending, retryCount });
						}
					}
				}
			} finally {
				flushingRef.current = false;
			}
		}

		void flush();

		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") {
				void flush();
			}
		});

		return () => subscription.remove();
	}, [status, token]);
}
