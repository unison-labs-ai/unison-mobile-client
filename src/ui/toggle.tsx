import { useEffect } from "react";
import { Pressable, StyleSheet } from "react-native";
import Animated, {
	Easing,
	interpolateColor,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";

import { colors, opacity, radii } from "./theme";

// Track geometry — the web toggle (36×20) scaled up to a 44pt-friendly
// touch target while keeping its proportions and 2px knob inset.
const TRACK_WIDTH = 44;
const TRACK_HEIGHT = 26;
const TRACK_PADDING = 2;
const KNOB_SIZE = TRACK_HEIGHT - TRACK_PADDING * 2;
const KNOB_TRAVEL = TRACK_WIDTH - TRACK_PADDING * 2 - KNOB_SIZE;

// Matches the web client's 180ms `ease` on both knob and track. Driven on the UI
// thread via Reanimated (shared value + interpolateColor worklet) so the toggle
// never animates from the JS thread.
const TIMING = { duration: 180, easing: Easing.bezier(0.25, 0.1, 0.25, 1) } as const;

/**
 * Shared switch primitive for boolean settings.
 *
 * Track ON = `primary` with a `primaryForeground` knob; track OFF =
 * `surface` with an `inkSubtle` knob, so the knob reads against the track
 * in both states (no white-on-white). Mirrors the web Toggle.
 */
export function Toggle({
	accessibilityLabel,
	checked,
	disabled,
	onCheckedChange,
}: {
	accessibilityLabel?: string;
	checked: boolean;
	disabled?: boolean;
	onCheckedChange: (checked: boolean) => void;
}) {
	const progress = useSharedValue(checked ? 1 : 0);

	useEffect(() => {
		progress.value = withTiming(checked ? 1 : 0, TIMING);
	}, [checked, progress]);

	const trackStyle = useAnimatedStyle(() => ({
		backgroundColor: interpolateColor(progress.value, [0, 1], [colors.surface, colors.primary]),
	}));
	const knobStyle = useAnimatedStyle(() => ({
		backgroundColor: interpolateColor(
			progress.value,
			[0, 1],
			[colors.inkSubtle, colors.primaryForeground],
		),
		transform: [{ translateX: progress.value * KNOB_TRAVEL }],
	}));

	return (
		<Pressable
			accessibilityLabel={accessibilityLabel ?? (checked ? "Disable" : "Enable")}
			accessibilityRole="switch"
			accessibilityState={{ checked, disabled }}
			disabled={disabled}
			hitSlop={8}
			onPress={() => onCheckedChange(!checked)}
			style={disabled ? styles.disabled : null}
		>
			<Animated.View style={[styles.track, trackStyle]}>
				<Animated.View style={[styles.knob, knobStyle]} />
			</Animated.View>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	disabled: {
		opacity: opacity.disabled,
	},
	knob: {
		borderRadius: KNOB_SIZE / 2,
		height: KNOB_SIZE,
		width: KNOB_SIZE,
	},
	track: {
		borderRadius: radii.pill,
		height: TRACK_HEIGHT,
		justifyContent: "center",
		padding: TRACK_PADDING,
		width: TRACK_WIDTH,
	},
});
