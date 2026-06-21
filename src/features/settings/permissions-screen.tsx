import type {
	AgentToolPermission,
	AgentToolPermissionDecision,
	ToolCatalogEntryWithAvailability,
} from "@unison/contracts";
import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { listToolPermissions, listTools, updateToolPermission } from "../../lib/api";
import { useApiQuery } from "../../lib/query";
import { queryClient } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import { InfoPanel, Section } from "../../ui/components";
import { NavHeader } from "../../ui/nav-header";
import { SegmentedControl } from "../../ui/segmented-control";
import { colors, radii, spacing } from "../../ui/theme";
import { fontFamily, type } from "../../ui/typography";
import { useAuth } from "../auth/auth-context";

const DECISIONS: readonly { label: string; value: AgentToolPermissionDecision }[] = [
	{ label: "Allow", value: "always_allow" },
	{ label: "Ask", value: "ask_for_approval" },
	{ label: "Block", value: "always_reject" },
];

const TOOLSET_LABELS: Record<string, string> = {
	artifact: "Artifacts",
	brain: "Brain",
	calendar: "Calendar",
	capture: "Captures",
	docs: "Docs",
	drive: "Drive",
	email: "Email drafts",
	gmail: "Gmail",
	memory: "Memory",
	notification: "Notifications",
	people: "People",
	reminder: "Reminders",
	sandbox: "Code",
	scheduled_session: "Scheduling",
	sheets: "Sheets",
	web: "Web",
};

function toolLocked(tool: ToolCatalogEntryWithAvailability): boolean {
	return tool.policyMode === "fixed";
}

function toolsetLabel(tool: ToolCatalogEntryWithAvailability): string {
	return (
		tool.displayGroup ??
		TOOLSET_LABELS[tool.toolsetId] ??
		tool.toolsetId.charAt(0).toUpperCase() + tool.toolsetId.slice(1).replaceAll("_", " ")
	);
}

// Default tool autonomy, grouped by toolset/integration (web settings parity).
// Per-tool: always allow ⇄ ask for approval ⇄ block. Fixed tools lock the
// control; outbound-delivery tools can hide or reject blanket always-allow.
export function PermissionsScreen() {
	const { session } = useAuth();
	const [error, setError] = useState<string | null>(null);
	const [savingTool, setSavingTool] = useState<string | null>(null);
	const [overrides, setOverrides] = useState<Record<string, AgentToolPermissionDecision>>({});

	const tools = useApiQuery(
		queryKeys.toolCatalog("chat"),
		useCallback(async (token: string) => listTools(token, "chat"), []),
		{ staleTime: 5 * 60_000 },
	);
	const permissions = useApiQuery(
		queryKeys.toolPermissions,
		useCallback(async (token: string) => listToolPermissions(token), []),
	);

	const permissionByTool = new Map<string, AgentToolPermission>();

	for (const permission of permissions.data ?? []) {
		permissionByTool.set(permission.toolName, permission);
	}

	const visibleTools = (tools.data?.tools ?? []).filter(
		(tool) => tool.visibility !== "hidden" && tool.availability !== "disabled",
	);
	const toolsByToolset = new Map<string, ToolCatalogEntryWithAvailability[]>();
	for (const tool of visibleTools) {
		const existing = toolsByToolset.get(tool.toolsetId) ?? [];
		existing.push(tool);
		toolsByToolset.set(tool.toolsetId, existing);
	}
	const groups = [...toolsByToolset.entries()]
		.map(([toolsetId, groupTools]) => ({
			label: toolsetLabel(groupTools[0]),
			toolsetId,
			tools: groupTools.sort((a, b) => a.title.localeCompare(b.title)),
		}))
		.sort((a, b) => a.label.localeCompare(b.label));

	async function decide(
		tool: ToolCatalogEntryWithAvailability,
		decision: AgentToolPermissionDecision,
	) {
		if (!session || savingTool) {
			return;
		}

		setSavingTool(tool.name);
		setError(null);
		setOverrides((current) => ({ ...current, [tool.name]: decision }));

		try {
			await updateToolPermission({
				request: { permission: decision },
				token: session.access_token,
				toolName: tool.name,
			});
			// `invalidateQueries` already refetches the active query — awaiting it is
			// the whole round-trip; a second `permissions.refresh()` would double-fetch.
			await queryClient.invalidateQueries({ queryKey: queryKeys.toolPermissions });
		} catch (saveError) {
			setError(saveError instanceof Error ? saveError.message : String(saveError));
			setOverrides((current) => {
				const next = { ...current };

				delete next[tool.name];

				return next;
			});
		} finally {
			setSavingTool(null);
		}
	}

	const loading = (tools.loading && !tools.data) || (permissions.loading && !permissions.data);

	return (
		<SafeAreaView edges={["bottom"]} style={styles.safe}>
			<NavHeader title="Permissions" />
			<ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
				{error ? <InfoPanel body={error} title="Couldn’t save" tone="warning" /> : null}
				{tools.error ? (
					<InfoPanel body={tools.error} title="Couldn’t load tools" tone="warning" />
				) : null}
				{loading ? (
					<View style={styles.loading}>
						<ActivityIndicator color={colors.inkSubtle} size="small" />
					</View>
				) : (
					groups.map((group) => (
						<Section key={group.toolsetId} title={group.label}>
							<View style={styles.group}>
								{group.tools.map((tool) => {
									const locked = toolLocked(tool);
									const blocksAlwaysAllow = !tool.canAlwaysAllow || tool.policyMode === "required";
									const current =
										overrides[tool.name] ??
										permissionByTool.get(tool.name)?.permission ??
										tool.defaultPermission;

									return (
										<View key={tool.name} style={styles.toolRow}>
											<View style={styles.toolText}>
												<Text numberOfLines={1} style={styles.toolTitle}>
													{tool.title}
												</Text>
												<Text numberOfLines={2} style={styles.toolDescription}>
													{tool.description}
												</Text>
											</View>
											<View style={styles.toolControl}>
												{locked ? (
													<Text style={styles.lockedLabel}>Fixed tool</Text>
												) : (
													<SegmentedControl
														disabled={savingTool === tool.name}
														isOptionDisabled={(decision) =>
															blocksAlwaysAllow && decision === "always_allow"
														}
														onChange={(decision) => void decide(tool, decision)}
														options={DECISIONS}
														value={current}
													/>
												)}
												{!locked && blocksAlwaysAllow ? (
													<Text style={styles.lockedLabel}>Always allow unavailable</Text>
												) : null}
											</View>
										</View>
									);
								})}
							</View>
						</Section>
					))
				)}
			</ScrollView>
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	content: {
		gap: spacing.lg,
		padding: spacing.lg,
		paddingBottom: spacing.xl,
	},
	group: {
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.lg,
		borderWidth: 1,
		overflow: "hidden",
	},
	loading: {
		alignItems: "center",
		paddingVertical: spacing.xl,
	},
	lockedLabel: {
		...type.extrasmall,
		color: colors.inkSubtle,
		fontFamily: fontFamily.medium,
	},
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
	toolControl: {
		alignItems: "flex-end",
	},
	toolDescription: {
		...type.extrasmall,
		color: colors.inkMuted,
	},
	toolRow: {
		borderBottomColor: colors.line,
		borderBottomWidth: 1,
		gap: spacing.sm,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	toolText: {
		gap: 2,
	},
	toolTitle: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
});
