import { parsePresentOptions } from "@unison/client-core";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { fontFamily, type } from "../../../ui/typography";
import type { ToolPart } from "../parts";

// Renders a present_options tool call as tappable buttons (e.g. Run now / Not
// now). Selecting one sends its label back as the user's next message — our own
// chat-block component, styled like the rest of the chat.
export function PresentOptionsCard({
	onSelect,
	tool,
}: {
	onSelect: (label: string) => void;
	tool: ToolPart;
}) {
	const [chosen, setChosen] = useState<string | null>(null);
	const parsed = parsePresentOptions(tool.input);
	if (!parsed) {
		return null;
	}

	return (
		<View style={styles.card}>
			<Text style={styles.title}>{parsed.title}</Text>
			<View style={styles.options}>
				{parsed.options.map((option) => {
					const primary = option.variant === "primary";
					const muted = chosen !== null && chosen !== option.id;
					return (
						<Pressable
							accessibilityRole="button"
							disabled={chosen !== null}
							key={option.id}
							onPress={() => {
								setChosen(option.id);
								onSelect(option.label);
							}}
							style={({ pressed }) => [
								styles.button,
								primary ? styles.buttonPrimary : styles.buttonSecondary,
								pressed ? styles.pressed : null,
								muted ? styles.muted : null,
							]}
						>
							<Text style={primary ? styles.labelPrimary : styles.labelSecondary}>
								{option.label}
							</Text>
						</Pressable>
					);
				})}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	button: {
		alignItems: "center",
		borderRadius: radii.md,
		justifyContent: "center",
		minHeight: 36,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.xs,
	},
	buttonPrimary: {
		backgroundColor: colors.primary,
	},
	buttonSecondary: {
		backgroundColor: colors.surface,
		borderColor: colors.border,
		borderWidth: 1,
	},
	card: {
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.md,
		borderWidth: 1,
		gap: spacing.sm,
		padding: spacing.md,
	},
	labelPrimary: {
		...type.small,
		color: colors.primaryForeground,
		fontFamily: fontFamily.medium,
	},
	labelSecondary: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	muted: {
		opacity: 0.5,
	},
	options: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: spacing.sm,
	},
	pressed: {
		opacity: opacity.pressed,
	},
	title: {
		...type.body,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
});
