import type { CaptureIntent } from "@unison/contracts";
import { StyleSheet, Text, View } from "react-native";

import { colors, radii, spacing } from "../../../ui/theme";
import { type } from "../../../ui/typography";

const INTENT_LABELS: Record<Exclude<CaptureIntent, "unknown">, string> = {
	meeting: "Meeting",
	note: "Note",
	request: "Request",
};

// The capture type chip (capture.md §5): the classifier's verdict, shown on
// capture session rows and the session source card. Neutral treatment — a
// category, not a status.
export function IntentChip({ intent }: { intent: CaptureIntent }) {
	if (intent === "unknown") {
		return null;
	}

	return (
		<View style={styles.chip}>
			<Text style={styles.label}>{INTENT_LABELS[intent]}</Text>
		</View>
	);
}

const styles = StyleSheet.create({
	chip: {
		backgroundColor: colors.primarySoft,
		borderRadius: radii.pill,
		paddingHorizontal: spacing.sm,
		paddingVertical: 2,
	},
	label: {
		...type.extrasmall,
		color: colors.inkMuted,
	},
});
