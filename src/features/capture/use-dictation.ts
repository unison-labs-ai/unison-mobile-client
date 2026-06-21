import { useRealtimeTranscription } from "./use-realtime-transcription";

// Composer dictation: speech-to-text that drops the transcript into the input
// field (it does NOT send, and does NOT create a brain capture). Toggling the
// mic starts/stops; on stop the final transcript is handed to `onTranscript`.
export function useDictation({ onTranscript }: { onTranscript: (text: string) => void }) {
	const transcription = useRealtimeTranscription();
	const dictating = transcription.state === "recording" || transcription.state === "starting";

	const toggle = async () => {
		if (transcription.state === "recording") {
			const result = await transcription.stop();

			if (result.transcript) {
				onTranscript(result.transcript);
			}

			return;
		}

		if (transcription.state === "idle" || transcription.state === "error") {
			await transcription.start().catch(() => undefined);
		}
	};

	return { dictating, error: transcription.error, toggle };
}
