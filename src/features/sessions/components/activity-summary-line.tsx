import { StyleSheet } from "react-native";

import { colors } from "../../../ui/theme";
import { type } from "../../../ui/typography";
import type { TurnActivity } from "../parts";
import { ShimmerText } from "./shimmer-text";

// The single shimmering "thinking" line at the very bottom of an active turn.
// Shows the latest reasoning summary, falling back to the running tool's label,
// then "On it" — the generic label is a sub-second placeholder now that the
// server emits a preflight phrase from the user message. Summary-only and
// ephemeral: it renders ONLY while the turn is streaming reasoning/tool work —
// never while user-facing text is streaming in — and leaves no trace once the
// turn completes (plan §4, decision #2).
export function ActivitySummaryLine({
	activity,
	runningToolLabel,
	visibleTextStreaming = false,
}: {
	activity: TurnActivity;
	runningToolLabel?: string;
	visibleTextStreaming?: boolean;
}) {
	if (!activity.streaming || visibleTextStreaming) {
		return null;
	}

	const label = activity.summary ?? runningToolLabel ?? "On it";

	return (
		<ShimmerText active numberOfLines={1} style={styles.line}>
			{label}
		</ShimmerText>
	);
}

const styles = StyleSheet.create({
	line: {
		...type.small,
		color: colors.inkSubtle,
	},
});
