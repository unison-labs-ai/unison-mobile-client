import { useEffect, useRef } from "react";
import { AppState } from "react-native";

import { useAuth } from "../auth/auth-context";
import { useConnectionStatus } from "../events/global-event-context";
import {
	type AudioRetentionRecord,
	loadAudioRetention,
	MAX_AUDIO_RETENTION_RETRIES,
	RETENTION_MAX_AGE_MS,
	removeAudioRetention,
	saveAudioRetention,
	uploadCaptureAudio,
} from "./audio-retention";
import { discardCaptureAudio } from "./capture-audio-cache";

/** Uploads cached audio for the repair re-pass — on launch, on foreground, and
 * when the event stream reconnects (mirrors usePendingCaptureFlush). Records
 * exist only for captures whose realtime transcript was incomplete, so each
 * one uploads once the capture has a server id, then is deleted. Records that
 * expire (24h) or keep failing are discarded, keeping "temporarily cached
 * audio" temporary. */
export function useAudioRetentionSweep() {
	const { session } = useAuth();
	const status = useConnectionStatus();
	const sweepingRef = useRef(false);

	const token = session?.access_token ?? null;

	useEffect(() => {
		if (!token || status !== "connected") {
			return;
		}

		async function discard(record: AudioRetentionRecord) {
			await discardCaptureAudio(record.clientCaptureId);
			await removeAudioRetention(record.clientCaptureId);
		}

		async function resolveRecord(record: AudioRetentionRecord, accessToken: string) {
			if (Date.now() - Date.parse(record.createdAt) > RETENTION_MAX_AGE_MS) {
				await discard(record);
				return;
			}

			if (!record.captureId) {
				// The capture never landed server-side (it may still be in the
				// pending-captures queue); keep the audio until it does or expires.
				return;
			}

			const uploaded = await uploadCaptureAudio({
				captureId: record.captureId,
				clientCaptureId: record.clientCaptureId,
				token: accessToken,
			});

			if (!uploaded) {
				await discard(record);
				return;
			}

			await removeAudioRetention(record.clientCaptureId);
		}

		async function sweep() {
			if (sweepingRef.current || !token) {
				return;
			}

			sweepingRef.current = true;

			try {
				const records = await loadAudioRetention();

				for (const record of records) {
					try {
						await resolveRecord(record, token);
					} catch {
						const retryCount = record.retryCount + 1;

						if (retryCount >= MAX_AUDIO_RETENTION_RETRIES) {
							await discard(record);
						} else {
							await saveAudioRetention({ ...record, retryCount });
						}
					}
				}
			} finally {
				sweepingRef.current = false;
			}
		}

		void sweep();

		const subscription = AppState.addEventListener("change", (state) => {
			if (state === "active") {
				void sweep();
			}
		});

		return () => subscription.remove();
	}, [status, token]);
}
