import type { AgentToolApproval, AgentToolApprovalDecisionRequest } from "@unison/contracts";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { Icon, type IconName } from "../../../ui/icons";
import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { fontFamily, type } from "../../../ui/typography";

// Generic verbs that read as bare actions on their own ("Create", "Run") — when
// the tool's last segment is one of these we prefix the domain so the title
// stays legible ("Create automation", "Run code").
const BARE_VERBS = new Set([
	"create",
	"update",
	"delete",
	"remove",
	"get",
	"list",
	"run",
	"test",
	"send",
	"set",
	"enable",
	"disable",
	"search",
	"add",
	"archive",
]);

const WRAPPER_SEGMENTS = new Set(["connector", "google"]);

function splitWords(segment: string): string {
	return segment
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.replace(/[._-]+/g, " ")
		.trim()
		.toLowerCase();
}

function sentenceCase(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "connector.google.calendar.createEvent" → "Create event"; "automation.create"
 *  → "Create automation"; "code.run" → "Run code". */
function humanizeToolTitle(toolName: string): string {
	const segments = toolName.split(".").filter(Boolean);
	const last = segments.at(-1) ?? toolName;
	const words = splitWords(last);
	const firstWord = words.split(" ")[0] ?? "";

	if (BARE_VERBS.has(firstWord) && !words.includes(" ")) {
		const domain = [...segments.slice(0, -1)]
			.reverse()
			.find((segment) => !WRAPPER_SEGMENTS.has(segment));
		if (domain) {
			return sentenceCase(`${words} ${splitWords(domain)}`);
		}
	}

	return sentenceCase(words);
}

function humanizeKey(key: string): string {
	return sentenceCase(splitWords(key)) || key;
}

const TOOL_ICONS: Array<{ icon: IconName; match: RegExp }> = [
	{ icon: "calendar", match: /calendar|event/ },
	{ icon: "mail", match: /gmail|email|mail|draft/ },
	{ icon: "bell", match: /remind|notif/ },
	{ icon: "table", match: /sheet/ },
	{ icon: "note", match: /doc|document|report|artifact|note/ },
	{ icon: "files", match: /drive|file/ },
	{ icon: "people", match: /people|contact|person/ },
	{ icon: "git-pull-request", match: /linear|issue|project/ },
	{ icon: "terminal", match: /code|sandbox/ },
	{ icon: "zap", match: /automation/ },
	{ icon: "sparkle", match: /brain|memory/ },
	{ icon: "mic", match: /capture|meeting|granola|transcript/ },
	{ icon: "globe", match: /web|search|http/ },
];

function toolIcon(toolName: string): IconName {
	const haystack = toolName.toLowerCase();
	return TOOL_ICONS.find(({ match }) => match.test(haystack))?.icon ?? "wrench";
}

type Detail = { block: boolean; key: string; label: string; value: string };

function buildDetails(input: Record<string, unknown>): Detail[] {
	const details: Detail[] = [];

	for (const [key, raw] of Object.entries(input)) {
		if (raw === null || raw === undefined || raw === "") continue;

		let value: string;
		let block = false;

		if (typeof raw === "string") {
			value = raw.trim();
			if (!value) continue;
			block = value.length > 56 || value.includes("\n");
		} else if (typeof raw === "number" || typeof raw === "boolean") {
			value = String(raw);
		} else if (Array.isArray(raw)) {
			if (raw.length === 0) continue;
			if (raw.every((item) => typeof item === "string" || typeof item === "number")) {
				value = raw.join(", ");
				block = value.length > 56;
			} else {
				value = JSON.stringify(raw, null, 2);
				block = true;
			}
		} else if (typeof raw === "object") {
			value = JSON.stringify(raw, null, 2);
			block = true;
		} else {
			continue;
		}

		details.push({ block, key, label: humanizeKey(key), value });
	}

	return details;
}

type DecidingAction = "allow" | "always" | "reject" | null;

// One pending tool approval, inline on Home's "Needs attention" and in-session
// where a turn paused (screens.md §1/§3). It reads as a plain request — the
// action, the agent's reasoning, the details — then the decisions the backend
// supports: Allow once, Always allow (durable per-tool grant, only when the tool
// permits it), and Reject. `onOpenSession` makes the whole card tappable (Home);
// in-session it is omitted.
export function ApprovalCard({
	approval,
	onDecide,
	onOpenSession,
}: {
	approval: AgentToolApproval;
	onDecide(request: AgentToolApprovalDecisionRequest): Promise<void>;
	onOpenSession?(): void;
}) {
	const [deciding, setDeciding] = useState<DecidingAction>(null);
	const [error, setError] = useState<string | null>(null);
	const canEscalate =
		approval.metadata.fixedTool !== true && approval.metadata.outboundDelivery !== true;
	const details = buildDetails(approval.input);

	const decide = async (
		action: Exclude<DecidingAction, null>,
		request: AgentToolApprovalDecisionRequest,
	) => {
		if (deciding) {
			return;
		}

		setDeciding(action);
		setError(null);

		try {
			await onDecide(request);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : String(caught));
		} finally {
			setDeciding(null);
		}
	};

	const body = (
		<>
			<View style={styles.header}>
				<View style={styles.iconChip}>
					<Icon
						color={colors.inkMuted}
						name={toolIcon(approval.toolName)}
						size={18}
						strokeWidth={1.75}
					/>
				</View>
				<View style={styles.headerText}>
					<Text numberOfLines={1} style={styles.title}>
						{humanizeToolTitle(approval.toolName)}
					</Text>
					{approval.requestedReason ? (
						<Text numberOfLines={2} style={styles.reason}>
							{approval.requestedReason}
						</Text>
					) : null}
				</View>
			</View>

			{details.length > 0 ? (
				<View style={styles.details}>
					{details.map((detail) => (
						<View key={detail.key} style={detail.block ? styles.detailBlock : styles.detailRow}>
							<Text style={detail.block ? styles.detailBlockLabel : styles.detailLabel}>
								{detail.label}
							</Text>
							<Text style={styles.detailValue}>{detail.value}</Text>
						</View>
					))}
				</View>
			) : null}

			{error ? <Text style={styles.error}>{error}</Text> : null}

			<View style={styles.actions}>
				<Pressable
					accessibilityLabel="Reject"
					accessibilityRole="button"
					disabled={deciding !== null}
					onPress={(event) => {
						event.stopPropagation();
						void decide("reject", { decision: "reject" });
					}}
					style={({ pressed }) => [
						styles.button,
						styles.reject,
						pressed || deciding === "reject" ? styles.pressed : null,
					]}
				>
					{deciding === "reject" ? (
						<ActivityIndicator color={colors.inkMuted} size="small" />
					) : (
						<Text style={styles.rejectText}>Reject</Text>
					)}
				</Pressable>
				<View style={styles.actionsRight}>
					<Pressable
						accessibilityLabel="Allow once"
						accessibilityRole="button"
						disabled={deciding !== null}
						onPress={(event) => {
							event.stopPropagation();
							void decide("allow", { decision: "approve" });
						}}
						style={({ pressed }) => [
							styles.button,
							styles.approve,
							pressed || deciding === "allow" ? styles.pressed : null,
						]}
					>
						{deciding === "allow" ? (
							<ActivityIndicator color={colors.primaryForeground} size="small" />
						) : (
							<Text style={styles.approveText}>Allow once</Text>
						)}
					</Pressable>
					{canEscalate ? (
						<Pressable
							accessibilityLabel="Always allow"
							accessibilityRole="button"
							disabled={deciding !== null}
							onPress={(event) => {
								event.stopPropagation();
								void decide("always", { decision: "approve", escalate: "always_allow" });
							}}
							style={({ pressed }) => [
								styles.button,
								styles.always,
								pressed || deciding === "always" ? styles.pressed : null,
							]}
						>
							{deciding === "always" ? (
								<ActivityIndicator color={colors.ink} size="small" />
							) : (
								<Text style={styles.alwaysText}>Always allow</Text>
							)}
						</Pressable>
					) : null}
				</View>
			</View>
		</>
	);

	if (onOpenSession) {
		return (
			<Pressable
				accessibilityRole="button"
				onPress={onOpenSession}
				style={({ pressed }) => [styles.card, pressed ? styles.cardPressed : null]}
			>
				{body}
			</Pressable>
		);
	}

	return <View style={styles.card}>{body}</View>;
}

const styles = StyleSheet.create({
	actions: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.sm,
		justifyContent: "space-between",
		paddingTop: spacing.xs,
	},
	actionsRight: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.sm,
	},
	always: {
		backgroundColor: colors.surface,
		borderColor: colors.border,
		borderWidth: 1,
	},
	alwaysText: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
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
		paddingHorizontal: spacing.md,
	},
	card: {
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.lg,
		borderWidth: 1,
		gap: spacing.sm,
		padding: spacing.md,
	},
	cardPressed: {
		opacity: opacity.pressed,
	},
	detailBlock: {
		gap: 2,
	},
	detailBlockLabel: {
		...type.extrasmall,
		color: colors.inkSubtle,
		letterSpacing: 0.4,
		textTransform: "uppercase",
	},
	detailLabel: {
		...type.small,
		color: colors.inkSubtle,
		width: 96,
	},
	detailRow: {
		flexDirection: "row",
		gap: spacing.sm,
	},
	details: {
		backgroundColor: colors.surface,
		borderColor: colors.line,
		borderRadius: radii.md,
		borderWidth: 1,
		gap: spacing.sm,
		padding: spacing.sm,
	},
	detailValue: {
		...type.small,
		color: colors.inkMuted,
		flex: 1,
	},
	error: {
		...type.extrasmall,
		color: colors.danger,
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
	iconChip: {
		alignItems: "center",
		backgroundColor: colors.surface,
		borderRadius: radii.md,
		height: 36,
		justifyContent: "center",
		width: 36,
	},
	pressed: {
		opacity: opacity.pressed,
	},
	reason: {
		...type.small,
		color: colors.inkMuted,
	},
	reject: {
		backgroundColor: "transparent",
	},
	rejectText: {
		...type.small,
		color: colors.inkSubtle,
		fontFamily: fontFamily.medium,
	},
	title: {
		...type.body,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
});
