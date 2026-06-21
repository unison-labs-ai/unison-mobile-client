import { type ReactNode, useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
	interpolate,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { headerBarPaddingTop } from "./header-layout";
import { colors, spacing } from "./theme";
import { type } from "./typography";

// Pages cross-fade, so each screen's header action mounts fresh — give it a
// horizontal spring kick (in from the right, slight overshoot left, settle)
// and the swap between screens reads as one icon morphing into the next,
// Linear's top-right transition.
const ACTION_SPRING = { damping: 26, mass: 1, stiffness: 420 } as const;

function ActionKick({ children }: { children: ReactNode }) {
	const progress = useSharedValue(0);

	useEffect(() => {
		progress.value = withSpring(1, ACTION_SPRING);
	}, [progress]);

	const style = useAnimatedStyle(() => ({
		opacity: interpolate(progress.value, [0, 0.5], [0, 1], "clamp"),
		transform: [{ translateX: (1 - progress.value) * 14 }],
	}));

	return <Animated.View style={style}>{children}</Animated.View>;
}

// Header for the three top-level destinations (navigation.md §4): a large
// title, optionally one page-scoped trailing action. Deliberately carries no
// avatar and no history icons — profile and the full map live in the menu.
export function PageHeader({ right, title }: { right?: ReactNode; title: string }) {
	const insets = useSafeAreaInsets();

	return (
		<View style={[styles.bar, { paddingTop: headerBarPaddingTop(insets.top) }]}>
			<Text style={styles.title}>{title}</Text>
			{/* Always rendered at a fixed footprint so the title never reflows and
			    header actions don't jump between screens with and without one. */}
			<View style={styles.right}>{right ? <ActionKick>{right}</ActionKick> : null}</View>
		</View>
	);
}

const styles = StyleSheet.create({
	bar: {
		alignItems: "center",
		flexDirection: "row",
		justifyContent: "space-between",
		paddingBottom: spacing.sm,
		paddingHorizontal: spacing.lg,
	},
	right: {
		alignItems: "flex-end",
		justifyContent: "center",
		minHeight: 36,
		minWidth: 36,
	},
	title: {
		...type.h3,
		color: colors.ink,
		flex: 1,
	},
});
