import { Redirect, Stack } from "expo-router";

import { useAuth } from "../../src/features/auth/auth-context";
import { useActionButtonRecording } from "../../src/features/capture/use-action-button-recording";
import { useAudioRetentionSweep } from "../../src/features/capture/use-audio-retention-sweep";
import { usePendingCaptureFlush } from "../../src/features/capture/use-pending-capture-flush";
import { GlobalEventProvider } from "../../src/features/events/global-event-context";
import { AppBottomBar } from "../../src/features/navigation/app-bottom-bar";
import { NotificationRouter } from "../../src/features/notifications/notification-router";
import { configureNotificationHandler } from "../../src/features/notifications/push";
import { LoadingScreen } from "../../src/ui/components";

configureNotificationHandler();

// Queued offline captures flush on launch / foreground / reconnect — mounted
// once, inside the event provider (capture.md §3). The audio-retention sweep
// rides the same triggers: it uploads cached capture audio for batch re-passes
// (repair / meeting diarization) and deletes everything else.
function PendingCaptureFlusher() {
	usePendingCaptureFlush();
	useAudioRetentionSweep();
	useActionButtonRecording();

	return null;
}

export default function AppLayout() {
	const { session, status } = useAuth();

	if (status === "loading") {
		return <LoadingScreen label="Restoring session" />;
	}

	if (!session && status !== "bootstrapping") {
		return <Redirect href="/sign-in" />;
	}

	return (
		<GlobalEventProvider>
			{session ? <NotificationRouter /> : null}
			{session ? <PendingCaptureFlusher /> : null}
			{/*
			 * Presentation is pinned per-route so a screen's transition never depends
			 * on the screen it was launched from. Every transition is a quick fade —
			 * pages dissolve into each other instead of sliding (Linear's measured
			 * page swap is a ~90ms pure cross-fade). The one exception is the
			 * session sheet: every chat — a fresh draft (/sessions/new) or an
			 * existing session — is the same full-screen panel sliding up from the
			 * bottom, Linear's agent panel. Capture is not a route at all (it's the
			 * bottom bar's in-place morph).
			 */}
			<Stack
				screenOptions={{
					animation: "fade",
					animationDuration: 100,
					// Freeze off-screen destinations: a covered screen stops running JS
					// (its always-on shimmer/skeleton opacity loops and effects pause)
					// until it's focused again. react-native-screens handles the repaint.
					freezeOnBlur: true,
					headerShown: false,
					presentation: "card",
				}}
			>
				<Stack.Screen
					name="sessions/[sessionId]"
					options={{
						animation: "slide_from_bottom",
						animationDuration: 320,
						presentation: "fullScreenModal",
					}}
				/>
			</Stack>
			{/* Persistent chrome: one bar above the Stack, never inside a screen —
			    pages fade beneath it while the bar (and a capture in flight)
			    carries straight through, exactly like Linear's. */}
			{session ? <AppBottomBar /> : null}
		</GlobalEventProvider>
	);
}
