import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { IconName } from "../../ui/icons";
import { colors, radii, spacing } from "../../ui/theme";
import { fontFamily, type } from "../../ui/typography";
import type { ToolPart } from "./parts";

// Two-level render dispatch, mirroring OpenCode: the part renderer hands a tool
// part to this registry, keyed by tool name → presentation (icon + human label +
// an optional rich body), with a generic fallback. Visuals follow Town.com's
// tool cards. The collapsed row stays deliberately clean — a past-tense action
// phrase only; all args/results live in the expanded body. See plan §3.

export type ToolPresentation = {
	body?: (tool: ToolPart) => ReactNode;
	// Default-open for cards that ARE the point of the turn (e.g. a draft).
	defaultOpen?: (tool: ToolPart) => boolean;
	icon: IconName;
	label: string;
};

// ── value accessors ─────────────────────────────────────────────────────────

function record(value: unknown): Record<string, unknown> | undefined {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

function str(source: Record<string, unknown> | undefined, key: string): string | undefined {
	const value = source?.[key];
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function list(source: Record<string, unknown> | undefined, key: string): unknown[] {
	const value = source?.[key];
	return Array.isArray(value) ? value : [];
}

function strList(source: Record<string, unknown> | undefined, key: string): string[] {
	return list(source, key).filter(
		(item): item is string => typeof item === "string" && item.trim().length > 0,
	);
}

function humanize(name: string): string {
	const spaced = name.replace(/[._-]+/g, " ").trim();
	return spaced.length > 0 ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : "tool";
}

function formatValue(value: unknown): string {
	if (value === null || value === undefined) {
		return "—";
	}

	if (typeof value === "string") {
		return value;
	}

	if (typeof value === "number" || typeof value === "boolean") {
		return String(value);
	}

	try {
		return JSON.stringify(value, null, 2);
	} catch {
		return String(value);
	}
}

// ── body atoms ──────────────────────────────────────────────────────────────

function Field({ label, lines, value }: { label: string; lines?: number; value: string }) {
	return (
		<View style={styles.field}>
			<Text style={styles.fieldLabel}>{label}</Text>
			<Text numberOfLines={lines} style={styles.fieldValue}>
				{value}
			</Text>
		</View>
	);
}

function StatusBadge({ tool }: { tool: ToolPart }) {
	const failed = tool.status === "error";
	const pending = tool.status === "pending";

	return (
		<View
			style={[
				styles.badge,
				failed ? styles.badgeError : pending ? styles.badgePending : styles.badgeOk,
			]}
		>
			<Text
				style={[
					styles.badgeText,
					failed ? styles.badgeTextError : pending ? styles.badgeTextPending : styles.badgeTextOk,
				]}
			>
				{failed ? "Failed" : pending ? "Pending approval" : "Completed"}
			</Text>
		</View>
	);
}

function ResultRow({
	snippet,
	subtitle,
	title,
}: {
	snippet?: string;
	subtitle?: string;
	title: string;
}) {
	return (
		<View style={styles.resultRow}>
			<Text numberOfLines={1} style={styles.resultTitle}>
				{title}
			</Text>
			{subtitle ? (
				<Text numberOfLines={1} style={styles.resultSubtitle}>
					{subtitle}
				</Text>
			) : null}
			{snippet ? (
				<Text numberOfLines={2} style={styles.resultSnippet}>
					{snippet}
				</Text>
			) : null}
		</View>
	);
}

function ResultList({ children }: { children: ReactNode }) {
	return <View style={styles.resultList}>{children}</View>;
}

function ErrorBody({ tool }: { tool: ToolPart }) {
	if (!tool.errorText) {
		return <StatusBadge tool={tool} />;
	}

	return (
		<View style={styles.body}>
			<StatusBadge tool={tool} />
			<Field label="Error" lines={6} value={tool.errorText} />
		</View>
	);
}

// The generic fallback body: a clean key/value view of the salient args, then a
// short result. Values are line-capped so a big payload can't blow out the card.
function GenericBody({ tool }: { tool: ToolPart }) {
	if (tool.status === "error") {
		return <ErrorBody tool={tool} />;
	}

	const input = record(tool.input);
	const output = record(tool.output);
	const inputKeys = input ? Object.keys(input).slice(0, 6) : [];
	const outputKeys = output ? Object.keys(output).slice(0, 6) : [];

	return (
		<View style={styles.body}>
			{inputKeys.map((key) => (
				<Field key={`in:${key}`} label={key} lines={3} value={formatValue(input?.[key])} />
			))}
			{outputKeys.length > 0 ? <View style={styles.divider} /> : null}
			{outputKeys.map((key) => (
				<Field key={`out:${key}`} label={key} lines={6} value={formatValue(output?.[key])} />
			))}
			{inputKeys.length === 0 && outputKeys.length === 0 ? <StatusBadge tool={tool} /> : null}
		</View>
	);
}

// ── per-tool bodies ─────────────────────────────────────────────────────────

function WebSearchBody({ tool }: { tool: ToolPart }) {
	if (tool.status === "error") {
		return <ErrorBody tool={tool} />;
	}

	const query = str(record(tool.input), "query");
	const results = list(record(tool.output), "results");

	if (results.length === 0) {
		return (
			<View style={styles.body}>
				{query ? <Field label="Query" value={query} /> : null}
				<Text style={styles.emptyText}>No results.</Text>
			</View>
		);
	}

	return (
		<View style={styles.body}>
			{query ? <Field label="Query" value={query} /> : null}
			<Text style={styles.resultsCount}>
				{results.length === 1 ? "1 result" : `${results.length} results`}
			</Text>
			<ResultList>
				{results.slice(0, 8).map((entry) => {
					const row = record(entry);
					const title = str(row, "title") ?? str(row, "url") ?? "Result";
					const key = str(row, "url") ?? str(row, "display_url") ?? title;

					return (
						<ResultRow
							key={key}
							snippet={str(row, "description")}
							subtitle={str(row, "display_url") ?? str(row, "url")}
							title={title}
						/>
					);
				})}
			</ResultList>
		</View>
	);
}

function EmailBody({ tool }: { tool: ToolPart }) {
	if (tool.status === "error") {
		return <ErrorBody tool={tool} />;
	}

	const message = record(record(tool.output)?.message) ?? record(tool.output);
	const subject = str(message, "subject");
	const from = str(message, "from") ?? str(message, "sender");
	const snippet = str(message, "snippet") ?? str(message, "preview");

	if (!subject && !from && !snippet) {
		return <GenericBody tool={tool} />;
	}

	return (
		<View style={styles.body}>
			<ResultList>
				<ResultRow snippet={snippet} subtitle={subject} title={from ?? subject ?? "Email"} />
			</ResultList>
			<View style={styles.badgeRow}>
				<View style={[styles.badge, styles.badgeOk]}>
					<Text style={[styles.badgeText, styles.badgeTextOk]}>Read</Text>
				</View>
			</View>
		</View>
	);
}

function DraftBody({ tool }: { tool: ToolPart }) {
	if (tool.status === "error") {
		return <ErrorBody tool={tool} />;
	}

	const input = record(tool.input);
	const recipients = [str(input, "to"), ...strList(input, "cc"), ...strList(input, "bcc")].filter(
		(item): item is string => Boolean(item),
	);
	const subject = str(input, "subject");
	const body = str(input, "body");

	return (
		<View style={styles.draftCard}>
			{recipients.length > 0 ? (
				<View style={styles.draftField}>
					<Text style={styles.draftFieldLabel}>To</Text>
					<View style={styles.chipRow}>
						{recipients.map((recipient) => (
							<View key={recipient} style={styles.chip}>
								<Text style={styles.chipText}>{recipient}</Text>
							</View>
						))}
					</View>
				</View>
			) : null}
			{subject ? (
				<View style={styles.draftField}>
					<Text style={styles.draftFieldLabel}>Subject</Text>
					<Text style={styles.draftSubject}>{subject}</Text>
				</View>
			) : null}
			{body ? (
				<>
					<View style={styles.divider} />
					<Text numberOfLines={8} style={styles.draftBody}>
						{body}
					</Text>
				</>
			) : null}
		</View>
	);
}

// ── registry ────────────────────────────────────────────────────────────────

const DRAFT_PRESENTATION: ToolPresentation = {
	body: (tool) => <DraftBody tool={tool} />,
	defaultOpen: () => true,
	icon: "mail-plus",
	label: "Drafted email",
};

const REGISTRY: Record<string, ToolPresentation> = {
	"artifact.appendTableRows": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "list-todo",
		label: "Appended ledger rows",
	},
	"artifact.create": {
		body: (tool) => <GenericBody tool={tool} />,
		defaultOpen: () => true,
		icon: "note",
		label: "Created artifact",
	},
	"artifact.update": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "note",
		label: "Updated artifact",
	},
	"brain.search": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "search",
		label: "Searched brain",
	},
	"connector.google.calendar.freeBusy": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "calendar",
		label: "Checked availability",
	},
	"connector.google.calendar.getEvent": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "calendar",
		label: "Read calendar event",
	},
	"connector.google.calendar.listEvents": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "calendar",
		label: "Listed calendar events",
	},
	"connector.google.calendar.createEvent": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "calendar",
		label: "Created calendar event",
	},
	"connector.google.calendar.updateEvent": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "calendar",
		label: "Updated calendar event",
	},
	"connector.google.calendar.deleteEvent": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "calendar",
		label: "Deleted calendar event",
	},
	"connector.google.people.search": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "people",
		label: "Searched contacts",
	},
	"connector.google.gmail.addLabel": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "tag",
		label: "Added Gmail label",
	},
	"connector.google.gmail.createDraft": {
		...DRAFT_PRESENTATION,
		label: "Created Gmail draft",
	},
	"connector.google.gmail.getMessage": {
		body: (tool) => <EmailBody tool={tool} />,
		icon: "mail",
		label: "Read email",
	},
	"connector.google.gmail.listLabels": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "tag",
		label: "Listed Gmail labels",
	},
	"connector.google.gmail.removeLabel": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "tag",
		label: "Removed Gmail label",
	},
	"connector.google.gmail.searchMessages": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "search",
		label: "Searched Gmail",
	},
	"email.draft.create": DRAFT_PRESENTATION,
	"email.draft.update": {
		...DRAFT_PRESENTATION,
		label: "Updated draft",
	},
	"notification.get": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "bell",
		label: "Read notification",
	},
	load_toolset: {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "wrench",
		label: "Loaded toolset",
	},
	"web.extract": {
		body: (tool) => <GenericBody tool={tool} />,
		icon: "globe",
		label: "Read web source",
	},
	"web.search": {
		body: (tool) => <WebSearchBody tool={tool} />,
		icon: "search",
		label: "Searched web",
	},
};

export function toolPresentation(name: string): ToolPresentation {
	return (
		REGISTRY[name] ?? {
			body: (tool) => <GenericBody tool={tool} />,
			icon: "wrench",
			label: `Called ${humanize(name)}`,
		}
	);
}

// The trailing status/count on the collapsed row. Undefined → just a chevron
// (Town.com keeps simple completed reads clean).
export function summarizeToolResult(tool: ToolPart): string | undefined {
	if (tool.status === "pending") {
		return "Pending approval";
	}

	if (tool.status === "error") {
		return "Failed";
	}

	if (tool.status !== "completed") {
		return undefined;
	}

	switch (tool.tool) {
		case "web.search": {
			const count = list(record(tool.output), "results").length;
			return count === 1 ? "1 result" : `${count} results`;
		}
		case "connector.google.gmail.searchMessages": {
			const count = list(record(tool.output), "messages").length;
			return count === 1 ? "1 message" : `${count} messages`;
		}
		case "connector.google.gmail.listLabels": {
			const count = list(record(tool.output), "labels").length;
			return count === 1 ? "1 label" : `${count} labels`;
		}
		case "connector.google.people.search": {
			const count = list(record(tool.output), "people").length;
			return count === 1 ? "1 contact" : `${count} contacts`;
		}
		case "connector.google.gmail.getMessage":
		case "connector.google.calendar.getEvent":
			return "Read";
		case "connector.google.gmail.addLabel":
			return "Label added";
		case "connector.google.gmail.removeLabel":
			return "Label removed";
		case "connector.google.calendar.listEvents": {
			const count = list(record(tool.output), "events").length;
			return count === 1 ? "1 event" : `${count} events`;
		}
		case "connector.google.calendar.freeBusy": {
			const count = list(record(tool.output), "busy").length;
			return count === 1 ? "1 busy block" : `${count} busy blocks`;
		}
		case "connector.google.calendar.createEvent":
			return "Event created";
		case "connector.google.calendar.updateEvent":
			return "Event updated";
		case "connector.google.calendar.deleteEvent":
			return "Event deleted";
		case "artifact.create":
			return "Artifact created";
		case "artifact.update":
			return "Artifact updated";
		case "artifact.appendTableRows": {
			const count = Number(record(tool.output)?.appendedRows ?? 0);
			return count === 1 ? "1 row appended" : `${count} rows appended`;
		}
		case "connector.google.gmail.createDraft":
		case "email.draft.create":
			return "Draft created";
		case "email.draft.update":
			return "Draft updated";
		default:
			return undefined;
	}
}

const styles = StyleSheet.create({
	badge: {
		alignSelf: "flex-start",
		borderRadius: radii.pill,
		paddingHorizontal: spacing.sm,
		paddingVertical: 2,
	},
	badgeError: {
		backgroundColor: colors.dangerSoft,
	},
	badgeOk: {
		backgroundColor: colors.positiveSoft,
	},
	badgePending: {
		backgroundColor: colors.warningSoft,
	},
	badgeRow: {
		flexDirection: "row",
	},
	badgeText: {
		...type.extrasmall,
		textTransform: "uppercase",
	},
	badgeTextError: {
		color: colors.danger,
	},
	badgeTextOk: {
		color: colors.positive,
	},
	badgeTextPending: {
		color: colors.warning,
	},
	body: {
		gap: spacing.sm,
	},
	chip: {
		backgroundColor: colors.surface,
		borderColor: colors.border,
		borderRadius: radii.pill,
		borderWidth: 1,
		paddingHorizontal: spacing.sm,
		paddingVertical: 2,
	},
	chipRow: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: spacing.xs,
	},
	chipText: {
		...type.extrasmall,
		color: colors.inkMuted,
	},
	divider: {
		backgroundColor: colors.line,
		height: 1,
	},
	draftBody: {
		...type.small,
		color: colors.inkMuted,
	},
	draftCard: {
		gap: spacing.sm,
	},
	draftField: {
		gap: spacing.xs,
	},
	draftFieldLabel: {
		...type.extrasmall,
		color: colors.inkSubtle,
		letterSpacing: 0.6,
		textTransform: "uppercase",
	},
	draftSubject: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	emptyText: {
		...type.small,
		color: colors.inkSubtle,
	},
	field: {
		gap: 2,
	},
	fieldLabel: {
		...type.extrasmall,
		color: colors.inkSubtle,
		letterSpacing: 0.6,
		textTransform: "uppercase",
	},
	fieldValue: {
		...type.small,
		color: colors.inkMuted,
	},
	resultList: {
		borderColor: colors.border,
		borderRadius: radii.md,
		borderWidth: 1,
		overflow: "hidden",
	},
	resultRow: {
		borderBottomColor: colors.line,
		borderBottomWidth: 1,
		gap: 2,
		padding: spacing.sm,
	},
	resultSnippet: {
		...type.small,
		color: colors.inkSubtle,
	},
	resultSubtitle: {
		...type.extrasmall,
		color: colors.inkSubtle,
	},
	resultTitle: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	resultsCount: {
		...type.extrasmall,
		color: colors.inkSubtle,
		letterSpacing: 0.6,
		textTransform: "uppercase",
	},
});
