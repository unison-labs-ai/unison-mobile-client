import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { fontFamily, type } from "../../../ui/typography";

const ICON_SLOT = 24;

// A full-width provider sign-in pill: leading brand icon, centred label. The
// icon is passed in so the button stays provider-agnostic and reusable (Google
// today; Apple / Email slot in once their flows are wired).
export function SocialSignInButton({
	disabled,
	icon,
	label,
	onPress,
}: {
	disabled?: boolean;
	icon: ReactNode;
	label: string;
	onPress?: () => void;
}) {
	return (
		<Pressable
			accessibilityLabel={label}
			accessibilityRole="button"
			disabled={disabled}
			onPress={onPress}
			style={({ pressed }) => [
				styles.button,
				pressed && !disabled ? styles.pressed : null,
				disabled ? styles.disabled : null,
			]}
		>
			<View style={styles.icon}>{icon}</View>
			<Text style={styles.label}>{label}</Text>
			<View style={styles.spacer} />
		</Pressable>
	);
}

const styles = StyleSheet.create({
	button: {
		alignItems: "center",
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.pill,
		borderWidth: 1,
		flexDirection: "row",
		minHeight: 56,
		paddingHorizontal: spacing.lg,
	},
	disabled: {
		opacity: opacity.disabled,
	},
	icon: {
		alignItems: "center",
		width: ICON_SLOT,
	},
	label: {
		...type.body,
		color: colors.ink,
		flex: 1,
		fontFamily: fontFamily.medium,
		textAlign: "center",
	},
	pressed: {
		opacity: opacity.pressed,
	},
	spacer: {
		width: ICON_SLOT,
	},
});
