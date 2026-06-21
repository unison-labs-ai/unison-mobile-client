import { useEffect, useRef } from "react";
import { Animated, type StyleProp, type TextStyle } from "react-native";

// OpenCode's `TextShimmer` is a background-clip:text moving gradient, which RN
// can't express without a masked-view + linear-gradient stack. The v1 stand-in
// is a gentle opacity pulse (0.55 ↔ 1.0) on the core Animated API (native-driven,
// no extra deps) — used for the running tool-card title and the bottom "thinking"
// line. Upgrade to a masked gradient in polish (plan §8.4).
const DIM = 0.55;
const PULSE_MS = 1100;

export function ShimmerText({
	active,
	children,
	numberOfLines,
	style,
}: {
	active: boolean;
	children: React.ReactNode;
	numberOfLines?: number;
	style?: StyleProp<TextStyle>;
}) {
	const opacity = useRef(new Animated.Value(1)).current;

	useEffect(() => {
		if (!active) {
			opacity.stopAnimation();
			opacity.setValue(1);
			return;
		}

		opacity.setValue(DIM);
		const loop = Animated.loop(
			Animated.sequence([
				Animated.timing(opacity, { duration: PULSE_MS, toValue: 1, useNativeDriver: true }),
				Animated.timing(opacity, { duration: PULSE_MS, toValue: DIM, useNativeDriver: true }),
			]),
		);
		loop.start();

		return () => loop.stop();
	}, [active, opacity]);

	return (
		<Animated.Text numberOfLines={numberOfLines} style={[style, { opacity }]}>
			{children}
		</Animated.Text>
	);
}
