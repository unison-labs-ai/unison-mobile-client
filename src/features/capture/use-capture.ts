import type { Capture, TranscriptSegment } from "@unison/contracts";
import { useCallback, useEffect, useRef, useState } from "react";

import {
	cancelAudioCapture,
	finishAudioCapture,
	MobileApiError,
	startAudioCapture,
	submitCaptureTranscript,
} from "../../lib/api";
import { queryClient } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import { useAuth } from "../auth/auth-context";
import { removeAudioRetention, saveAudioRetention } from "./audio-retention";
import { createClientCaptureId, MAX_LOCKED_RECORDING_MS, segmentFromText } from "./capture";
import { type CaptureAudioCache, createCaptureAudioCache } from "./capture-audio-cache";
import {
	beginCaptureBackgroundTask,
	completeRecordingActivity,
	dismissRecordingActivity,
	endCaptureBackgroundTask,
	markRecordingProcessing,
	setNativeRecordingState,
	startRecordingActivity,
} from "./live-activity";
import { savePendingCapture } from "./pending-captures";
import { recordRecentCapture } from "./recent-capture-store";
import { useRealtimeTranscription } from "./use-realtime-transcription";

// What the Home placeholder card shows while the capture's session spins up.
function capturePreview(transcript: string): string {
	const collapsed = transcript.replace(/\s+/g, " ").trim();

	return collapsed.length > 80 ? `${collapsed.slice(0, 77)}…` : collapsed;
}

// The lifecycle of a single hands-free capture, surfaced to the overlay so it
// can show the right glyph (mic → spinner → check) and auto-dismiss on success.
export type CapturePhase = "done" | "error" | "idle" | "processing" | "recording";

// Hands-free capture is always "locked" mode on the wire — there is no
// press-hold variant anymore.
const CAPTURE_MODE = "locked" as const;

// Only queue a failed finalize for retry when it could plausibly succeed later.
function isTransient(error: unknown): boolean {
	if (error instanceof MobileApiError) {
		return error.status >= 500 || error.status === 408 || error.status === 429;
	}

	return true;
}

function deviceLanguageHint(): string {
	try {
		const locale = Intl.DateTimeFormat().resolvedOptions().locale;
		const language = locale.split("-")[0]?.toLowerCase();

		return language && language.length >= 2 ? language : "en";
	} catch {
		return "en";
	}
}

// Home "capture a thought": tap to start a hands-free voice note, tap again to
// stop → finalize → the worker ingests it into the brain. No chat is opened.
// While recording, raw PCM is teed into the on-device safety cache; after
// finalize the audio-retention sweep either uploads it (incomplete transcript
// → repair; meeting intent → diarization upgrade) or deletes it. A transient
// finalize failure is kept on-device and retried (pending queue). The animated
// overlay drives this via start()/stop()/cancel() and reads `phase` + `level`.
export function useCapture() {
	const { session } = useAuth();
	const audioCacheRef = useRef<CaptureAudioCache | null>(null);
	const transcription = useRealtimeTranscription({
		onChunk: (pcm16) => audioCacheRef.current?.append(pcm16),
	});
	const {
		cancel: cancelTranscription,
		level,
		start: startTranscription,
		state: transcriptionState,
		stop: stopTranscription,
	} = transcription;

	const [capture, setCapture] = useState<Capture | null>(null);
	const [phase, setPhase] = useState<CapturePhase>("idle");
	const [error, setError] = useState<string | null>(null);

	const clientCaptureIdRef = useRef<string | null>(null);
	const captureRef = useRef<Capture | null>(null);
	const finalizingRef = useRef(false);
	const stateRef = useRef(transcriptionState);

	useEffect(() => {
		stateRef.current = transcriptionState;
	}, [transcriptionState]);

	const resetAfter = useCallback(() => {
		captureRef.current = null;
		clientCaptureIdRef.current = null;
		audioCacheRef.current = null;
		setCapture(null);
	}, []);

	const discardAudioCache = useCallback(async (clientCaptureId: string | null) => {
		const cache = audioCacheRef.current;

		audioCacheRef.current = null;
		await cache?.discard().catch(() => undefined);

		if (clientCaptureId) {
			await removeAudioRetention(clientCaptureId).catch(() => undefined);
		}
	}, []);

	const finalize = useCallback(
		async (options: { autoStopped?: boolean } = {}) => {
			if (!session || finalizingRef.current || stateRef.current !== "recording") {
				return;
			}

			finalizingRef.current = true;
			setPhase("processing");
			// Stopping the mic below tears down the audio background mode that keeps the
			// app alive, so a Stop tapped while backgrounded would be suspended mid-submit.
			// Hold a background-task assertion across the whole finalize; released below.
			beginCaptureBackgroundTask();
			void markRecordingProcessing();

			try {
				const result = await stopTranscription();
				const cache = audioCacheRef.current;
				// Keep the recorded audio only when the realtime transcript came back
				// incomplete (a network gap or drain-ceiling truncation) so the worker
				// can recover the missing words from it. A complete transcript needs no
				// re-pass — drop the audio now.
				const manifest = result.incomplete
					? ((await cache?.finalize().catch(() => null)) ?? null)
					: null;

				if (!result.incomplete) {
					await cache?.discard().catch(() => undefined);
				}

				if (!result.transcript) {
					// Nothing was said — discard rather than save an empty note.
					const existing = captureRef.current;

					if (existing) {
						await cancelAudioCapture({
							captureId: existing.id,
							token: session.access_token,
						}).catch(() => undefined);
					}

					await discardAudioCache(clientCaptureIdRef.current);
					resetAfter();
					setNativeRecordingState(false, null);
					void dismissRecordingActivity();
					setError("Didn't catch anything — tap to try again.");
					setPhase("error");
					return;
				}

				const segments: TranscriptSegment[] =
					result.segments.length > 0
						? result.segments
						: [segmentFromText(0, result.transcript, result.durationMs)];
				const cid = clientCaptureIdRef.current ?? createClientCaptureId();
				const request = {
					durationMs: result.durationMs,
					languageHint: deviceLanguageHint(),
					metadata: {
						autoStopped: options.autoStopped ?? false,
						transcriptIncomplete: result.incomplete,
					},
					mode: CAPTURE_MODE,
					segments,
					timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
					transcript: result.transcript,
				};
				const existing = captureRef.current;
				const retainAudio = manifest !== null;

				try {
					const submitted = existing
						? await finishAudioCapture({
								captureId: existing.id,
								request: { ...request, clientCaptureId: cid },
								token: session.access_token,
							})
						: await submitCaptureTranscript(session.access_token, {
								...request,
								clientCaptureId: cid,
							});

					if (retainAudio) {
						await saveAudioRetention({
							captureId: submitted.id,
							clientCaptureId: cid,
							createdAt: new Date().toISOString(),
							retryCount: 0,
						}).catch(() => undefined);
					}

					// The sheet collapses into Home's live card — record the capture so
					// the card exists before the session row arrives (capture.md §4).
					recordRecentCapture({
						captureId: submitted.id,
						clientCaptureId: cid,
						finalizedAt: Date.now(),
						preview: submitted.title ?? capturePreview(result.transcript),
						status: "submitted",
					});
					void queryClient.invalidateQueries({ queryKey: queryKeys.threads });
					void queryClient.invalidateQueries({ queryKey: queryKeys.captures });
					setNativeRecordingState(false, null);
					void completeRecordingActivity(submitted.id);
				} catch (submitError) {
					if (!isTransient(submitError)) {
						throw submitError;
					}

					await savePendingCapture({
						captureId: existing?.id ?? null,
						clientCaptureId: cid,
						createdAt: new Date().toISOString(),
						durationMs: result.durationMs,
						languageHint: request.languageHint,
						metadata: request.metadata,
						mode: CAPTURE_MODE,
						retryCount: 0,
						segments,
						timezone: request.timezone,
						transcript: result.transcript,
					});

					if (retainAudio) {
						await saveAudioRetention({
							captureId: existing?.id ?? null,
							clientCaptureId: cid,
							createdAt: new Date().toISOString(),
							retryCount: 0,
						}).catch(() => undefined);
					}

					recordRecentCapture({
						captureId: existing?.id ?? null,
						clientCaptureId: cid,
						finalizedAt: Date.now(),
						preview: capturePreview(result.transcript),
						status: "queued",
					});

					setNativeRecordingState(false, null);
					void dismissRecordingActivity();
				}

				resetAfter();
				setPhase("done");
			} catch (finalizeError) {
				setError(finalizeError instanceof Error ? finalizeError.message : String(finalizeError));
				await discardAudioCache(clientCaptureIdRef.current);
				resetAfter();
				setNativeRecordingState(false, null);
				void dismissRecordingActivity();
				setPhase("error");
			} finally {
				finalizingRef.current = false;
				endCaptureBackgroundTask();
			}
		},
		[discardAudioCache, resetAfter, session, stopTranscription],
	);

	const start = useCallback(async () => {
		if (!session || stateRef.current === "recording" || stateRef.current === "starting") {
			return;
		}

		const clientCaptureId = createClientCaptureId();

		clientCaptureIdRef.current = clientCaptureId;
		audioCacheRef.current = createCaptureAudioCache(clientCaptureId);
		setError(null);
		setPhase("recording");

		try {
			await startTranscription();
			// Reflect recording synchronously so a stop that lands before the state
			// effect re-runs is still handled correctly.
			stateRef.current = "recording";
			void startRecordingActivity();
			setNativeRecordingState(true, null);
			const created = await startAudioCapture(session.access_token, {
				clientCaptureId,
				metadata: { client: "expo" },
				mode: CAPTURE_MODE,
				timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
			});

			captureRef.current = created;
			setCapture(created);
		} catch (beginError) {
			setError(beginError instanceof Error ? beginError.message : String(beginError));
			await discardAudioCache(clientCaptureId);
			resetAfter();
			setNativeRecordingState(false, null);
			void dismissRecordingActivity();
			setPhase("error");
		}
	}, [discardAudioCache, resetAfter, session, startTranscription]);

	const stop = useCallback(() => {
		void finalize();
	}, [finalize]);

	const cancel = useCallback(async () => {
		if (stateRef.current === "recording" || stateRef.current === "starting") {
			await cancelTranscription();
		}

		const existing = captureRef.current;

		if (existing && session) {
			await cancelAudioCapture({ captureId: existing.id, token: session.access_token }).catch(
				() => undefined,
			);
		}

		await discardAudioCache(clientCaptureIdRef.current);
		resetAfter();
		setNativeRecordingState(false, null);
		void dismissRecordingActivity();
		setError(null);
		setPhase("idle");
	}, [cancelTranscription, discardAudioCache, resetAfter, session]);

	// Hands-free recordings auto-finalize at the maximum duration.
	useEffect(() => {
		if (phase === "recording" && transcription.elapsedMs >= MAX_LOCKED_RECORDING_MS) {
			void finalize({ autoStopped: true });
		}
	}, [finalize, phase, transcription.elapsedMs]);

	return {
		cancel,
		capture,
		elapsedMs: transcription.elapsedMs,
		error,
		level,
		link: transcription.link,
		phase,
		start,
		stop,
	};
}
