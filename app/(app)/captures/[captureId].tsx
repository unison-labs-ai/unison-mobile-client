import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";

import { useAuth } from "../../../src/features/auth/auth-context";
import { listThreads } from "../../../src/lib/api";
import { LoadingScreen } from "../../../src/ui/components";

// Deep-link landing for the Live Activity's "Recording sent · Tap to view". A capture
// promotes to a session asynchronously on the server, so the session id may not exist
// yet when the tap arrives. We poll the thread list for the session carrying this
// captureId and replace into it; if it never shows we fall back Home, where the live
// capture card lives. (Plan §6.7 — v1 capture-addressed deep link + in-app resolve.)
const POLL_INTERVAL_MS = 1500;
const POLL_TIMEOUT_MS = 30_000;

export default function CaptureResolverRoute() {
	const { captureId } = useLocalSearchParams<{ captureId: string }>();
	const { session } = useAuth();

	useEffect(() => {
		if (!captureId || !session) {
			router.replace("/");
			return;
		}

		let active = true;
		let timer: ReturnType<typeof setTimeout> | null = null;
		const startedAt = Date.now();

		const poll = async () => {
			try {
				const { threads } = await listThreads(session.access_token);
				const match = threads.find((thread) => thread.captureId === captureId);

				if (!active) {
					return;
				}

				if (match) {
					router.replace(`/sessions/${match.id}`);
					return;
				}
			} catch {
				// transient — keep polling until the timeout, then settle Home
			}

			if (!active) {
				return;
			}

			if (Date.now() - startedAt > POLL_TIMEOUT_MS) {
				router.replace("/");
				return;
			}

			timer = setTimeout(poll, POLL_INTERVAL_MS);
		};

		void poll();

		return () => {
			active = false;
			if (timer) {
				clearTimeout(timer);
			}
		};
	}, [captureId, session]);

	return <LoadingScreen label="Opening your note" />;
}
