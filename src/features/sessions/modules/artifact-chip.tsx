import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "../../../ui/icons";
import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { fontFamily, type } from "../../../ui/typography";
import type { ToolPart } from "../parts";
import { resolveArtifactId } from "./email-artifact";

// The in-transcript card for an email draft — the mobile counterpart of the web
// ArtifactChip. Instead of the generic expand-in-place ToolCard, it opens the
// email module sheet on tap (where the draft is editable + sendable). The agent
// no longer restates the body in chat, so this chip is the way to see it.

const EMAIL_MODULE_TOOLS = new Set(["email.draft.create", "email.draft.update"]);

/** Whether a tool produces an email module (and so renders as a tappable chip). */
export function isEmailModuleTool(tool: string): boolean {
	return EMAIL_MODULE_TOOLS.has(tool);
}

function subjectOf(tool: ToolPart): string | null {
	const input = tool.input;
	if (input && typeof input === "object") {
		const value = (input as Record<string, unknown>).subject;
		if (typeof value === "string" && value.trim().length > 0) {
			return value.trim();
		}
	}
	return null;
}

export function ArtifactChip({
	onOpen,
	tool,
}: {
	onOpen: (artifactId: string) => void;
	tool: ToolPart;
}) {
	const artifactId = resolveArtifactId(tool);
	const running = tool.status === "pending" || tool.status === "running";
	const failed = tool.status === "error";
	const label = tool.tool === "email.draft.update" ? "Updated email" : "Drafted email";
	const subject = subjectOf(tool);
	const subtitle = failed ? "Failed" : running ? "Writing…" : (subject ?? "Tap to open");
	const disabled = running || failed || !artifactId;

	return (
		<Pressable
			accessibilityRole="button"
			disabled={disabled}
			onPress={() => artifactId && onOpen(artifactId)}
			style={({ pressed }) => [styles.chip, pressed && !disabled ? styles.pressed : null]}
		>
			<View style={styles.iconWrap}>
				<Icon color={colors.inkMuted} name="mail-plus" size={16} />
			</View>
			<View style={styles.text}>
				<Text style={styles.label}>{label}</Text>
				<Text numberOfLines={1} style={[styles.subtitle, failed ? styles.subtitleError : null]}>
					{subtitle}
				</Text>
			</View>
			{disabled ? null : <Icon color={colors.inkSubtle} name="chevron-right" size={16} />}
		</Pressable>
	);
}

const styles = StyleSheet.create({
	chip: {
		alignItems: "center",
		backgroundColor: colors.surfaceMuted,
		borderRadius: radii.md,
		flexDirection: "row",
		gap: spacing.sm,
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.sm,
	},
	iconWrap: {
		alignItems: "center",
		height: 20,
		justifyContent: "center",
		width: 20,
	},
	label: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	pressed: {
		opacity: opacity.pressed,
	},
	subtitle: {
		...type.extrasmall,
		color: colors.inkSubtle,
	},
	subtitleError: {
		color: colors.danger,
	},
	text: {
		flex: 1,
		gap: 1,
	},
});
