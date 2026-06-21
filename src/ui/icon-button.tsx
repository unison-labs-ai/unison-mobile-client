import { Pressable, StyleSheet } from "react-native";

import { Icon, type IconName } from "./icons";
import { colors, opacity } from "./theme";

// A circular, tappable icon. `background` defaults to transparent (a plain
// glyph); pass a colour for a filled chip-style button.
export function IconButton({
	accessibilityLabel,
	background = "transparent",
	color = colors.ink,
	diameter = 40,
	disabled,
	name,
	onPress,
	size = 22,
}: {
	accessibilityLabel: string;
	background?: string;
	color?: string;
	diameter?: number;
	disabled?: boolean;
	name: IconName;
	onPress?: () => void;
	size?: number;
}) {
	return (
		<Pressable
			accessibilityLabel={accessibilityLabel}
			accessibilityRole="button"
			disabled={disabled}
			hitSlop={8}
			onPress={onPress}
			style={({ pressed }) => [
				styles.base,
				{
					backgroundColor: background,
					borderRadius: diameter / 2,
					height: diameter,
					width: diameter,
				},
				pressed && !disabled ? styles.pressed : null,
				disabled ? styles.disabled : null,
			]}
		>
			<Icon color={color} name={name} size={size} />
		</Pressable>
	);
}

const styles = StyleSheet.create({
	base: {
		alignItems: "center",
		justifyContent: "center",
	},
	disabled: {
		opacity: opacity.disabled,
	},
	pressed: {
		opacity: opacity.pressed,
	},
});
