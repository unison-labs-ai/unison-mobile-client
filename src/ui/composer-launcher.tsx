import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "./icons";
import { colors, opacity, spacing } from "./theme";
import { fontFamily } from "./typography";

// The collapsed, non-editable form of the composer — Home's hero (the text
// door; the capture button is the voice door). The whole bar is one trigger
// that opens the composer overlay; the trailing send glyph is decorative.
export function ComposerLauncher({
	onPress,
	placeholder = "Ask anything…",
}: {
	onPress?: () => void;
	placeholder?: string;
}) {
	return (
		<Pressable
			accessibilityLabel={placeholder}
			accessibilityRole="button"
			onPress={onPress}
			style={({ pressed }) => [styles.bar, pressed ? styles.pressed : null]}
		>
			<Text style={styles.placeholder}>{placeholder}</Text>
			<View pointerEvents="none" style={styles.sendHint}>
				<Icon color={colors.inkSubtle} name="send" size={18} />
			</View>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	// Resting form of the composer — same surface, border and radius as the
	// expanded field so opening it reads as the same element waking up.
	bar: {
		alignItems: "center",
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: 22,
		borderWidth: 1,
		flexDirection: "row",
		justifyContent: "space-between",
		minHeight: 56,
		paddingLeft: spacing.lg,
		paddingRight: spacing.sm,
	},
	placeholder: {
		color: colors.inkSubtle,
		fontFamily: fontFamily.regular,
		fontSize: 16,
	},
	pressed: {
		opacity: opacity.pressed,
	},
	sendHint: {
		alignItems: "center",
		backgroundColor: colors.primarySoft,
		borderRadius: 18,
		height: 36,
		justifyContent: "center",
		width: 36,
	},
});
