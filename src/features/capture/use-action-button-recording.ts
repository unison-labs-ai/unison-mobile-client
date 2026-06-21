import { useEffect } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { UnisonLiveActivityNative } from "../../../modules/unison-live-activity";
import { dispatchRecordingCommand } from "./recording-control";

// Bridges the native Action Button / Live Activity Stop intents to the live capture:
//
//   • while the app is alive, an intent posts a Darwin notification → the native
//     module emits `onRecordingCommand` → we dispatch into the registered controls;
//   • on cold start and on every return to the foreground we drain any command an
//     intent left in shared state before JS existed to hear it.
//
// Mounted once in the (app) layout alongside the other capture lifecycle helpers, so
// it only runs while authed. A no-op when the native module isn't linked.
export function useActionButtonRecording(): void {
	useEffect(() => {
		const native = UnisonLiveActivityNative;
		if (!native) {
			return;
		}

		const drainPending = () => {
			try {
				const command = native.consumePendingCommand();
				if (command) {
					dispatchRecordingCommand(command);
				}
			} catch {
				// best-effort drain
			}
		};

		const subscription = native.addListener("onRecordingCommand", ({ command }) => {
			dispatchRecordingCommand(command);
		});

		const appStateSubscription = AppState.addEventListener("change", (status: AppStateStatus) => {
			if (status === "active") {
				drainPending();
			}
		});

		// Drain whatever opened us — the Action Button's "start" lands here on launch.
		// Deferred a tick so the bottom bar (a sibling) has registered its controls
		// before we dispatch the cold-start command.
		const initialDrain = setTimeout(drainPending, 0);

		return () => {
			clearTimeout(initialDrain);
			subscription.remove();
			appStateSubscription.remove();
		};
	}, []);
}
