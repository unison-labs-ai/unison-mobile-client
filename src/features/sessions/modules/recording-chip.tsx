import type { CaptureIntent } from "@unison/contracts";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "../../../ui/icons";
import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { fontFamily, type } from "../../../ui/typography";

// The in-transcript card for a recorded meeting or note — the capture
// counterpart of the email ArtifactChip. It rides just above the user message
// the recording triggered (a humanized prompt), showing the recording's title
// and its classification, and opens the transcript drawer on tap. Spoken
// requests get no chip: their transcript is the user message itself.

const INTENT_LABEL: Record<CaptureIntent, string> = {
	meeting: "Meeting",
	note: "Note",
	request: "Recording",
	unknown: "Recording",
};

export function RecordingChip({
	captureId,
	intent,
	onOpen,
	title,
}: {
	captureId: string;
	intent: CaptureIntent;
	onOpen: (captureId: string) => void;
	title: string | null;
}) {
	const headline = title?.trim() || "Recording";

	return (
		<Pressable
			accessibilityRole="button"
			onPress={() => onOpen(captureId)}
			style={({ pressed }) => [styles.chip, pressed ? styles.pressed : null]}
		>
			<View style={styles.iconWrap}>
				<Icon color={colors.inkMuted} name="mic" size={16} />
			</View>
			<View style={styles.text}>
				<Text numberOfLines={1} style={styles.label}>
					{headline}
				</Text>
				<Text style={styles.subtitle}>{INTENT_LABEL[intent]}</Text>
			</View>
			<Icon color={colors.inkSubtle} name="chevron-right" size={16} />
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
	text: {
		flex: 1,
		gap: 1,
	},
});
