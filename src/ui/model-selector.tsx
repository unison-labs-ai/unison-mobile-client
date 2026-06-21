import { Pressable, StyleSheet, Text } from "react-native";

import { Icon } from "./icons";
import { colors, opacity, radii, spacing } from "./theme";
import { fontFamily, type } from "./typography";

// The "Auto ▾" reasoning/model picker shown inside the composer. The menu it
// opens is wired in a later step; for now it surfaces the active label.
export function ModelSelector({
	model = "Auto",
	onPress,
}: {
	model?: string;
	onPress?: () => void;
}) {
	return (
		<Pressable
			accessibilityLabel="Choose model"
			accessibilityRole="button"
			onPress={onPress}
			style={({ pressed }) => [styles.pill, pressed ? styles.pressed : null]}
		>
			<Text style={styles.label}>{model}</Text>
			<Icon color={colors.inkMuted} name="chevron-down" size={16} />
		</Pressable>
	);
}

const styles = StyleSheet.create({
	label: {
		...type.small,
		color: colors.inkMuted,
		fontFamily: fontFamily.medium,
	},
	pill: {
		alignItems: "center",
		backgroundColor: colors.primarySoft,
		borderRadius: radii.pill,
		flexDirection: "row",
		gap: spacing.xs,
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.xs,
	},
	pressed: {
		opacity: opacity.pressed,
	},
});
