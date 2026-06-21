import { useEffect, useRef } from "react";
import { Animated, type StyleProp, StyleSheet, type ViewStyle } from "react-native";

import { colors, radii } from "../../../ui/theme";

// Pulsing placeholder bar shown where the generated session title will land —
// the same rhythm as ShimmerText, but a block: until the title job resolves
// there is no meaningful text to show (echoing the user's first message as a
// fake title is exactly what this replaces).
const DIM = 0.45;
const PULSE_MS = 1100;

export function TitleSkeleton({
	height = 14,
	style,
	width = 132,
}: {
	height?: number;
	style?: StyleProp<ViewStyle>;
	width?: number;
}) {
	const pulse = useRef(new Animated.Value(1)).current;

	useEffect(() => {
		pulse.setValue(DIM);
		const loop = Animated.loop(
			Animated.sequence([
				Animated.timing(pulse, { duration: PULSE_MS, toValue: 1, useNativeDriver: true }),
				Animated.timing(pulse, { duration: PULSE_MS, toValue: DIM, useNativeDriver: true }),
			]),
		);
		loop.start();

		return () => loop.stop();
	}, [pulse]);

	return <Animated.View style={[styles.bar, { height, opacity: pulse, width }, style]} />;
}

const styles = StyleSheet.create({
	bar: {
		backgroundColor: colors.surface,
		borderRadius: radii.sm,
	},
});
