import * as Linking from "expo-linking";
import { Platform } from "react-native";

import { UnisonLiveActivityNative } from "../../../modules/unison-live-activity";

// Guarded, app-level facade over the native Live Activity module. Every call is a
// no-op whenever the native module isn't linked (Android, web, Expo Go, or any build
// made before the iOS target existed), so the capture lifecycle never needs its own
// platform checks. A Live Activity is a nicety — calls swallow errors so the Dynamic
// Island can never break a recording.

function nativeModule() {
	if (Platform.OS !== "ios") {
		return null;
	}
	return UnisonLiveActivityNative;
}

export function liveActivitySupported(): boolean {
	try {
		return nativeModule()?.isSupported() ?? false;
	} catch {
		return false;
	}
}

// Mirror the recording flag into the shared App Group store that the Action Button
// intents read to decide whether a press should start or stop.
export function setNativeRecordingState(isRecording: boolean, captureId: string | null): void {
	try {
		nativeModule()?.setRecordingState(isRecording, captureId);
	} catch {
		// best-effort shared-state write
	}
}

export async function startRecordingActivity(): Promise<void> {
	try {
		await nativeModule()?.startActivity(Date.now());
	} catch {
		// best-effort
	}
}

export async function markRecordingProcessing(): Promise<void> {
	try {
		await nativeModule()?.updateActivity("processing", null);
	} catch {
		// best-effort
	}
}

// Hold an OS background-task assertion across a finalize. A Stop tapped in the Dynamic
// Island while the app is backgrounded stops the mic — which tears down the `audio`
// background mode keeping the app alive — so the transcript drain + submit would
// otherwise race a suspension and hang until the app is reopened. Begin before the mic
// stops; always end in the finalize's `finally`.
export function beginCaptureBackgroundTask(): void {
	try {
		nativeModule()?.beginBackgroundTask();
	} catch {
		// best-effort keep-alive
	}
}

export function endCaptureBackgroundTask(): void {
	try {
		nativeModule()?.endBackgroundTask();
	} catch {
		// best-effort
	}
}

// Recording finished and the capture was submitted: flip the Island to its "sent"
// frame with a deep link to the (eventually-promoted) session, then let it linger a
// few minutes so the user can tap through.
export async function completeRecordingActivity(captureId: string): Promise<void> {
	const native = nativeModule();
	if (!native) {
		return;
	}
	try {
		const deepLink = Linking.createURL(`captures/${captureId}`);
		await native.updateActivity("sent", deepLink);
		await native.endActivity(false);
	} catch {
		// best-effort
	}
}

// Recording was cancelled or finished with nothing worth showing — dismiss now.
export async function dismissRecordingActivity(): Promise<void> {
	try {
		await nativeModule()?.endActivity(true);
	} catch {
		// best-effort
	}
}
