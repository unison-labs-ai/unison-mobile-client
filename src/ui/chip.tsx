import { Pressable, StyleSheet, Text } from "react-native";

import { colors, opacity, radii, spacing } from "./theme";
import { type } from "./typography";

// A rounded pill used for suggestions and other tappable shortcuts.
export function Chip({
	label,
	onPress,
	selected = false,
}: {
	label: string;
	onPress?: () => void;
	selected?: boolean;
}) {
	return (
		<Pressable
			accessibilityRole="button"
			onPress={onPress}
			style={({ pressed }) => [
				styles.chip,
				selected ? styles.selected : null,
				pressed ? styles.pressed : null,
			]}
		>
			<Text numberOfLines={1} style={styles.label}>
				{label}
			</Text>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	chip: {
		backgroundColor: colors.surface,
		borderColor: colors.border,
		borderRadius: radii.pill,
		borderWidth: 1,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	label: {
		...type.small,
		color: colors.inkMuted,
	},
	pressed: {
		opacity: opacity.pressed,
	},
	selected: {
		backgroundColor: colors.primarySoft,
	},
});
