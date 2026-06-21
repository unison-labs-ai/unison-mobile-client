import { memo } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import Animated, { type SharedValue, useAnimatedStyle } from "react-native-reanimated";

import { Icon } from "../../ui/icons";
import { colors, opacity } from "../../ui/theme";
import type { CapturePhase } from "./use-capture";

// The capture circle: a calm disc that *only* moves when you do. The halo's
// scale and opacity map the live mic level directly — the level is already
// attack/decay-smoothed at the audio-buffer rate, so no animation objects are
// created here (creating springs/timings inside animated styles restarts them
// on every render — the jitter bug). Silence reads as stillness; speech blooms.
const DISC = 104;
const FIELD = 220;

function Halo({
	expand,
	level,
	opacityScale,
}: {
	expand: number;
	level: SharedValue<number>;
	opacityScale: number;
}) {
	const style = useAnimatedStyle(() => {
		const loudness = Math.min(1, Math.max(0, level.value));

		return {
			opacity: loudness * opacityScale,
			transform: [{ scale: 1 + loudness * expand }],
		};
	});

	return <Animated.View pointerEvents="none" style={[styles.halo, style]} />;
}

export const CaptureVisualizer = memo(function CaptureVisualizer({
	level,
	onPress,
	phase,
}: {
	level: SharedValue<number>;
	onPress(): void;
	phase: CapturePhase;
}) {
	const busy = phase === "processing" || phase === "done";

	const discStyle = useAnimatedStyle(() => {
		const loudness = Math.min(1, Math.max(0, level.value));

		return { transform: [{ scale: 1 + loudness * 0.07 }] };
	});

	return (
		<View style={styles.field}>
			<Halo expand={0.95} level={level} opacityScale={0.14} />
			<Halo expand={0.5} level={level} opacityScale={0.26} />
			<Animated.View style={discStyle}>
				<Pressable
					accessibilityLabel={phase === "recording" ? "Stop and save" : "Try again"}
					accessibilityRole="button"
					disabled={busy}
					hitSlop={16}
					onPress={onPress}
					style={({ pressed }) => [styles.disc, pressed && !busy ? styles.discPressed : null]}
				>
					{phase === "processing" ? (
						<ActivityIndicator color={colors.primaryForeground} size="large" />
					) : phase === "done" ? (
						<Icon color={colors.positive} name="check" size={44} strokeWidth={2.5} />
					) : (
						<Icon color={colors.primaryForeground} name="mic" size={38} />
					)}
				</Pressable>
			</Animated.View>
		</View>
	);
});

const styles = StyleSheet.create({
	disc: {
		alignItems: "center",
		backgroundColor: colors.primary,
		borderRadius: DISC / 2,
		height: DISC,
		justifyContent: "center",
		width: DISC,
	},
	discPressed: {
		opacity: opacity.pressed,
	},
	field: {
		alignItems: "center",
		height: FIELD,
		justifyContent: "center",
		width: FIELD,
	},
	halo: {
		backgroundColor: colors.inkMuted,
		borderRadius: DISC / 2,
		height: DISC,
		position: "absolute",
		width: DISC,
	},
});
