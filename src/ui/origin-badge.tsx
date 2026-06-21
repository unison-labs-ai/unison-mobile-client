import { StyleSheet, Text, View } from "react-native";

import { Icon, type IconName } from "./icons";
import { colors, radii, spacing } from "./theme";
import { type } from "./typography";

// The shared origin badge: a calm bordered pill with the origin's glyph and,
// optionally, its label. Categorical, not a status — so it stays neutral ink
// rather than borrowing the status tints.
export function OriginBadge({
	icon,
	label,
	showLabel = true,
}: {
	icon: IconName;
	label: string;
	showLabel?: boolean;
}) {
	return (
		<View accessibilityLabel={label} style={styles.badge}>
			<Icon color={colors.inkSubtle} name={icon} size={12} />
			{showLabel ? <Text style={styles.label}>{label}</Text> : null}
		</View>
	);
}

const styles = StyleSheet.create({
	badge: {
		alignItems: "center",
		alignSelf: "flex-start",
		backgroundColor: colors.surface,
		borderColor: colors.border,
		borderRadius: radii.pill,
		borderWidth: 1,
		flexDirection: "row",
		gap: 4,
		paddingHorizontal: spacing.sm,
		paddingVertical: 3,
	},
	label: {
		...type.extrasmall,
		color: colors.inkMuted,
	},
});
