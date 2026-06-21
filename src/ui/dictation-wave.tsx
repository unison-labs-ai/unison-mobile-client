import { memo, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
	Easing,
	type SharedValue,
	useAnimatedStyle,
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";

import { colors } from "./theme";

// The dictation waveform (the web composer's recording bar, in the nav pill):
// a row of slim bars whose heights ride the live mic level. Bars animate via
// scaleY transforms — never layout — so 26 of them stay free at 60fps
// (Reanimated performance guide: transforms over width/height). The level is
// already attack/decay-smoothed at the audio-buffer rate, so styles map it
// directly; no animation objects are created per frame or per render.
const BAR_COUNT = 26;
const BAR_WIDTH = 3;
const BAR_GAP = 4;
const MIN_SCALE = 0.16;
const PHASE_MS = 1200;
// Silence still breathes: a phase-driven shimmer keeps the wave alive between
// words (a dead-flat line reads as "not listening" — and on the simulator the
// mic can be pure silence, so this floor must be visible on its own: ≥1px of
// travel on the mid bars). Speech is lifted onto a perceptual curve — RMS is
// linear in energy, but loudness isn't, so sqrt makes quiet speech visibly
// move the bars.
const IDLE_ENERGY = 0.16;

// Per-bar weights so the wave has a natural envelope (taller mid, calmer
// ends) without randomness (stable across renders).
const WEIGHTS = Array.from({ length: BAR_COUNT }, (_, index) => {
	const centered = Math.sin((index / (BAR_COUNT - 1)) * Math.PI);

	return 0.45 + 0.55 * centered;
});

function Bar({
	index,
	level,
	phase,
}: {
	index: number;
	level: SharedValue<number>;
	phase: SharedValue<number>;
}) {
	const style = useAnimatedStyle(() => {
		const loudness = Math.sqrt(Math.min(1, Math.max(0, level.value)));
		const energy = IDLE_ENERGY + (1 - IDLE_ENERGY) * loudness;
		const wobble = 0.7 + 0.3 * Math.sin((phase.value + index / BAR_COUNT) * Math.PI * 2);
		const scale = MIN_SCALE + energy * wobble * WEIGHTS[index] * (1 - MIN_SCALE);

		return { transform: [{ scaleY: scale }] };
	});

	return <Animated.View style={[styles.bar, style]} />;
}

export const DictationWave = memo(function DictationWave({
	height = 26,
	level,
}: {
	height?: number;
	level: SharedValue<number>;
}) {
	const phase = useSharedValue(0);

	useEffect(() => {
		phase.value = withRepeat(
			withTiming(1, { duration: PHASE_MS, easing: Easing.linear }),
			-1,
			false,
		);
	}, [phase]);

	return (
		<View pointerEvents="none" style={[styles.row, { height }]}>
			{WEIGHTS.map((_, index) => (
				<View key={`bar-${String(index)}`} style={{ height }}>
					<Bar index={index} level={level} phase={phase} />
				</View>
			))}
		</View>
	);
});

const styles = StyleSheet.create({
	bar: {
		backgroundColor: colors.ink,
		borderRadius: BAR_WIDTH / 2,
		flex: 1,
		width: BAR_WIDTH,
	},
	row: {
		alignItems: "center",
		flexDirection: "row",
		gap: BAR_GAP,
		justifyContent: "center",
	},
});
