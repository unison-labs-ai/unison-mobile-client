import type { RecordingCommand } from "../../../modules/unison-live-activity";

// The bridge between out-of-band recording triggers (the Action Button, the Live
// Activity Stop button) and the ONE live capture instance. The capture lives in the
// bottom bar — persistent chrome mounted once (navigation: "capture is not a route").
// The bar registers its start/stop here on mount; the native command bridge
// (use-action-button-recording) dispatches into them. Module-level on purpose,
// exactly like recent-capture-store: the registry must outlive any single render.

export type RecordingControls = {
	start(): void;
	stop(): void;
};

let controls: RecordingControls | null = null;

export function registerRecordingControls(next: RecordingControls): () => void {
	controls = next;
	return () => {
		// Only clear if we're still the active owner — a remount may have already
		// registered newer controls before this cleanup runs.
		if (controls === next) {
			controls = null;
		}
	};
}

export function dispatchRecordingCommand(command: RecordingCommand): void {
	if (!controls) {
		return;
	}
	if (command === "start") {
		controls.start();
	} else {
		controls.stop();
	}
}

export function recordingControlsRegistered(): boolean {
	return controls !== null;
}
