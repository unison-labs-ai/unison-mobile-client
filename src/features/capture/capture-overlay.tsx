import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
	Easing,
	runOnJS,
	type SharedValue,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BlurOverlay } from "../../ui/blur-overlay";
import { headerSafeTop } from "../../ui/header-layout";
import { IconButton } from "../../ui/icon-button";
import { colors, spacing } from "../../ui/theme";
import { fontFamily, type } from "../../ui/typography";
import { formatElapsed } from "./capture";
import { CaptureVisualizer } from "./capture-visualizer";
import type { CapturePhase } from "./use-capture";
import type { TranscriptionLink } from "./use-realtime-transcription";

// Same timing family as the bar morph it rides on (Linear's measured profile:
// ~200ms standard-curve in, ~110ms out) so the blur, the bar's waveform morph
// and this content read as one motion, not three.
const FADE_IN = { duration: 200, easing: Easing.bezier(0.4, 0, 0.2, 1) } as const;
const FADE_OUT = { duration: 110, easing: Easing.bezier(0.4, 0, 0.2, 1) } as const;

// The capture surface (capture.md §2), an in-place overlay rather than a
// route: the page content blurs and fades beneath it, the bottom bar morphs
// into the waveform under it, and the voice-reactive circle takes the center.
// The entrance/exit progress is a shared value driven from an effect — styles
// only read it (re-renders here are constant: the timer), so the animation
// never restarts mid-flight.
//
// Deliberately NO live transcript here: watching one's own words appear
// invites proof-reading mid-thought. The surface shows that it is listening
// (waveform, timer) and how the pipeline is doing (`link`), nothing more.
export function CaptureOverlay({
	elapsedMs,
	error,
	level,
	link,
	onCancel,
	onCirclePress,
	phase,
	visible,
}: {
	elapsedMs: number;
	error: string | null;
	level: SharedValue<number>;
	link: TranscriptionLink;
	onCancel(): void;
	onCirclePress(): void;
	phase: CapturePhase;
	visible: boolean;
}) {
	const insets = useSafeAreaInsets();
	const progress = useSharedValue(0);
	const [mounted, setMounted] = useState(false);

	useEffect(() => {
		if (visible) {
			setMounted(true);
			progress.value = withTiming(1, FADE_IN);
			return;
		}

		progress.value = withTiming(0, FADE_OUT, (finished) => {
			if (finished) {
				runOnJS(setMounted)(false);
			}
		});
	}, [progress, visible]);

	const overlayStyle = useAnimatedStyle(() => ({
		opacity: progress.value,
	}));

	const contentStyle = useAnimatedStyle(() => ({
		opacity: progress.value,
		transform: [{ translateY: (1 - progress.value) * 12 }],
	}));

	if (!mounted && !visible) {
		return null;
	}

	const caption =
		phase === "error"
			? "Tap the circle to try again"
			: phase === "processing"
				? "Finishing transcription…"
				: "Tap to stop & save";
	// The mic records through connection trouble (the engine replays buffered
	// audio after reconnecting) — say so instead of pretending all is well.
	const linkNote =
		phase === "recording" && link === "reconnecting"
			? "Reconnecting — keep talking, nothing is lost"
			: phase === "recording" && link === "catching_up"
				? "Transcription catching up…"
				: null;

	return (
		<Animated.View pointerEvents={visible ? "auto" : "none"} style={[styles.root, overlayStyle]}>
			<BlurOverlay intensity={50} />
			<Animated.View
				style={[
					styles.body,
					contentStyle,
					{ paddingBottom: insets.bottom + 120, paddingTop: headerSafeTop(insets.top) },
				]}
			>
				<View style={styles.header}>
					<IconButton
						accessibilityLabel="Cancel capture"
						background={colors.surface}
						diameter={40}
						name="close"
						onPress={onCancel}
					/>
					<View style={styles.headerCenter}>
						<Text style={styles.timer}>
							{phase === "recording" ? formatElapsed(elapsedMs) : " "}
						</Text>
						<Text style={[styles.caption, phase === "error" ? styles.captionError : null]}>
							{phase === "error" ? (error ?? "Something went wrong") : caption}
						</Text>
					</View>
					<View style={styles.headerSpacer} />
				</View>
				<View style={styles.center}>
					<CaptureVisualizer level={level} onPress={onCirclePress} phase={phase} />
					<View style={styles.statusWrap}>
						{linkNote ? (
							<Text style={styles.linkNote}>{linkNote}</Text>
						) : phase === "recording" ? (
							<Text style={styles.listening}>Listening…</Text>
						) : null}
					</View>
				</View>
			</Animated.View>
		</Animated.View>
	);
}

const styles = StyleSheet.create({
	body: {
		flex: 1,
	},
	caption: {
		...type.small,
		color: colors.inkMuted,
	},
	captionError: {
		color: colors.danger,
	},
	center: {
		alignItems: "center",
		flex: 1,
		gap: spacing.lg,
		justifyContent: "center",
		paddingHorizontal: spacing.xl,
	},
	header: {
		alignItems: "flex-start",
		flexDirection: "row",
		paddingHorizontal: spacing.lg,
		paddingVertical: spacing.sm,
	},
	headerCenter: {
		alignItems: "center",
		flex: 1,
		gap: 2,
		paddingTop: spacing.xs,
	},
	headerSpacer: {
		width: 40,
	},
	linkNote: {
		...type.small,
		color: colors.inkMuted,
		textAlign: "center",
	},
	listening: {
		...type.small,
		color: colors.inkSubtle,
	},
	root: {
		bottom: 0,
		left: 0,
		position: "absolute",
		right: 0,
		top: 0,
	},
	statusWrap: {
		justifyContent: "flex-start",
		minHeight: 48,
	},
	timer: {
		...type.h6,
		color: colors.ink,
		fontFamily: fontFamily.medium,
		fontVariant: ["tabular-nums"],
		minHeight: 24,
	},
});
