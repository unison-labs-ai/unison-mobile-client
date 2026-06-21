import { requireOptionalNativeModule } from "expo";

// Typed surface of the native iOS module (ios/UnisonLiveActivityModule.swift).
// Everything funnels through here; src/features/capture/live-activity.ts adds the
// platform/availability guards and the higher-level capture mapping.

export type RecordingPhase = "recording" | "processing" | "sent";
export type RecordingCommand = "start" | "stop";

export type RecordingState = {
	isRecording: boolean;
	captureId: string | null;
};

export type RecordingCommandEvent = { command: RecordingCommand };
export type ActivityPushTokenEvent = { token: string };

export type LiveActivitySubscription = { remove(): void };

type UnisonLiveActivityNativeModule = {
	// Live Activities available on this device and not disabled by the user.
	isSupported(): boolean;
	// Shared App-Group state, also read/written by the App Intents.
	getRecordingState(): RecordingState;
	setRecordingState(isRecording: boolean, captureId: string | null): void;
	// Cold-start drain of a command an intent left before JS was alive to hear it.
	consumePendingCommand(): RecordingCommand | null;
	// Keep the app alive across a finalize kicked off while backgrounded (the Live
	// Activity Stop button) so the transcript drain + submit finish before iOS suspends.
	beginBackgroundTask(): void;
	endBackgroundTask(): void;
	// Dynamic Island lifecycle.
	startActivity(startedAtMs: number): Promise<void>;
	updateActivity(phase: RecordingPhase, deepLink: string | null): Promise<void>;
	endActivity(immediate: boolean): Promise<void>;
	addListener(
		event: "onRecordingCommand",
		listener: (payload: RecordingCommandEvent) => void,
	): LiveActivitySubscription;
	addListener(
		event: "onActivityPushToken",
		listener: (payload: ActivityPushTokenEvent) => void,
	): LiveActivitySubscription;
};

// `null` whenever the native module isn't linked: Android, web, Expo Go, or any
// build produced before the iOS Live Activity target existed. Callers MUST treat
// this as optional — see live-activity.ts for the guarded wrapper.
export const UnisonLiveActivityNative = requireOptionalNativeModule(
	"UnisonLiveActivity",
) as unknown as UnisonLiveActivityNativeModule | null;
