import type { SessionTriggerReference, ThreadMessage } from "@unison/contracts";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon, type IconName } from "../../../ui/icons";
import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { type } from "../../../ui/typography";
import { triggerReferenceFromMessage } from "../chat-turns";

// Triggered sessions open with a source card, not a fake user bubble: the
// stored first message is a typed trigger reference (or, for sessions from
// before the reference model, a compiled runbook we collapse behind a chip).

function presentationFor(reference: SessionTriggerReference): {
	icon: IconName;
	label: string;
} {
	const eventType = reference.source?.eventType ?? "";

	if (eventType.startsWith("gmail")) {
		return { icon: "mail", label: "Via email" };
	}

	if (eventType.startsWith("calendar")) {
		return { icon: "calendar", label: "Calendar event" };
	}

	switch (reference.kind) {
		case "schedule":
			return { icon: "clock", label: "Scheduled run" };
		case "capture":
			return { icon: "mic", label: "Capture" };
		case "automation_call":
			return { icon: "sparkle", label: "Automation call" };
		case "manual_run":
			return { icon: "sparkle", label: "Manual run" };
		default:
			return { icon: "globe", label: "Source event" };
	}
}

function formatWhen(value: string): string | null {
	const date = new Date(value);

	if (Number.isNaN(date.getTime())) {
		return null;
	}

	return date.toLocaleString(undefined, {
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		month: "short",
	});
}

export function TriggerReferenceCard({ message }: { message: ThreadMessage }) {
	const [expanded, setExpanded] = useState(false);
	const reference = triggerReferenceFromMessage(message);

	if (!reference) {
		// Legacy automation runbook message: collapse behind a chip, expandable
		// for anyone who wants to inspect what the run was sent.
		return (
			<Pressable
				onPress={() => setExpanded((current) => !current)}
				style={({ pressed }) => [styles.card, pressed ? styles.pressed : null]}
			>
				<View style={styles.header}>
					<View style={styles.iconWrap}>
						<Icon color={colors.inkMuted} name="sparkle" size={18} />
					</View>
					<View style={styles.headerText}>
						<Text style={styles.label}>Automation run</Text>
						<Text style={styles.meta}>
							{expanded ? "Tap to hide run input" : "Triggered automatically · tap for run input"}
						</Text>
					</View>
				</View>
				{expanded ? (
					<Text numberOfLines={40} style={styles.snippet}>
						{message.content}
					</Text>
				) : null}
			</Pressable>
		);
	}

	const presentation = presentationFor(reference);
	const when = formatWhen(reference.occurredAt);

	return (
		<View style={styles.card}>
			<View style={styles.header}>
				<View style={styles.iconWrap}>
					<Icon color={colors.inkMuted} name={presentation.icon} size={18} />
				</View>
				<View style={styles.headerText}>
					<Text style={styles.label}>{[presentation.label, when].filter(Boolean).join(" · ")}</Text>
					{reference.display.title ? (
						<Text numberOfLines={2} style={styles.title}>
							{reference.display.title}
						</Text>
					) : null}
					{reference.display.actor ? (
						<Text numberOfLines={1} style={styles.meta}>
							{reference.display.actor}
						</Text>
					) : null}
				</View>
			</View>
			{reference.display.snippet ? (
				<Text numberOfLines={3} style={styles.snippet}>
					{reference.display.snippet}
				</Text>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	card: {
		backgroundColor: colors.surface,
		borderColor: colors.border,
		borderRadius: radii.lg,
		borderWidth: 1,
		gap: spacing.sm,
		padding: spacing.md,
	},
	header: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.sm,
	},
	headerText: {
		flex: 1,
		gap: 2,
	},
	iconWrap: {
		alignItems: "center",
		backgroundColor: colors.surfaceMuted,
		borderRadius: radii.md,
		height: 36,
		justifyContent: "center",
		width: 36,
	},
	label: {
		...type.extrasmall,
		color: colors.inkMuted,
		textTransform: "uppercase",
	},
	meta: {
		...type.small,
		color: colors.inkMuted,
	},
	pressed: {
		opacity: opacity.pressed,
	},
	snippet: {
		...type.small,
		color: colors.inkMuted,
	},
	title: {
		...type.body,
		color: colors.ink,
	},
});
