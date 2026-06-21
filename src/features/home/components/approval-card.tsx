import type { AgentToolApproval } from "@unison/contracts";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { fontFamily, type } from "../../../ui/typography";

function humanToolName(toolName: string): string {
	return toolName.replaceAll(/[._]/g, " ");
}

// One pending tool approval, inline on Home's Needs attention (screens.md §1):
// the action, the requesting session's reasoning, and Approve / Deny right in
// the feed. This is where draft-by-agent, send-by-human physically happens.
export function ApprovalCard({
	approval,
	onDecide,
	onOpenSession,
}: {
	approval: AgentToolApproval;
	onDecide(decision: "approve" | "reject"): Promise<void>;
	onOpenSession(): void;
}) {
	const [deciding, setDeciding] = useState<"approve" | "reject" | null>(null);
	const [error, setError] = useState<string | null>(null);

	const decide = async (decision: "approve" | "reject") => {
		if (deciding) {
			return;
		}

		setDeciding(decision);
		setError(null);

		try {
			await onDecide(decision);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : String(caught));
		} finally {
			setDeciding(null);
		}
	};

	return (
		<Pressable
			accessibilityRole="button"
			onPress={onOpenSession}
			style={({ pressed }) => [styles.card, pressed ? styles.cardPressed : null]}
		>
			<Text numberOfLines={1} style={styles.title}>
				Approve: {humanToolName(approval.toolName)}
			</Text>
			{approval.requestedReason ? (
				<Text numberOfLines={2} style={styles.reason}>
					{approval.requestedReason}
				</Text>
			) : null}
			{error ? <Text style={styles.error}>{error}</Text> : null}
			<View style={styles.actions}>
				<Pressable
					accessibilityLabel="Approve"
					accessibilityRole="button"
					disabled={deciding !== null}
					onPress={(event) => {
						event.stopPropagation();
						void decide("approve");
					}}
					style={({ pressed }) => [
						styles.button,
						styles.approve,
						pressed || deciding === "approve" ? styles.pressed : null,
					]}
				>
					{deciding === "approve" ? (
						<ActivityIndicator color={colors.primaryForeground} size="small" />
					) : (
						<Text style={styles.approveText}>Approve</Text>
					)}
				</Pressable>
				<Pressable
					accessibilityLabel="Deny"
					accessibilityRole="button"
					disabled={deciding !== null}
					onPress={(event) => {
						event.stopPropagation();
						void decide("reject");
					}}
					style={({ pressed }) => [
						styles.button,
						styles.deny,
						pressed || deciding === "reject" ? styles.pressed : null,
					]}
				>
					{deciding === "reject" ? (
						<ActivityIndicator color={colors.danger} size="small" />
					) : (
						<Text style={styles.denyText}>Deny</Text>
					)}
				</Pressable>
			</View>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	actions: {
		flexDirection: "row",
		gap: spacing.sm,
		paddingTop: spacing.xs,
	},
	approve: {
		backgroundColor: colors.primary,
	},
	approveText: {
		...type.small,
		color: colors.primaryForeground,
		fontFamily: fontFamily.medium,
	},
	button: {
		alignItems: "center",
		borderRadius: radii.md,
		justifyContent: "center",
		minHeight: 36,
		minWidth: 88,
		paddingHorizontal: spacing.md,
	},
	card: {
		gap: spacing.xs,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	cardPressed: {
		backgroundColor: colors.primarySoft,
	},
	deny: {
		backgroundColor: colors.dangerSoft,
	},
	denyText: {
		...type.small,
		color: colors.danger,
		fontFamily: fontFamily.medium,
	},
	error: {
		...type.extrasmall,
		color: colors.danger,
	},
	pressed: {
		opacity: opacity.pressed,
	},
	reason: {
		...type.small,
		color: colors.inkMuted,
	},
	title: {
		...type.body,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
});
