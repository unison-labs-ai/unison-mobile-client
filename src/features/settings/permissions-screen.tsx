import type {
	AgentToolPermission,
	AgentToolPermissionDecision,
	AgentToolSideEffectClass,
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

// Hard floors (the agent-permissions security model): outbound sends and
// destructive actions can never be auto-allowed — a human approves every
// execution. Rendered as locked rows, not hidden ones.
const FLOOR_CLASSES = new Set<AgentToolSideEffectClass>(["destructive", "external_send"]);

const CLASS_ORDER: AgentToolSideEffectClass[] = [
	"read",
	"internal_write",
	"external_draft",
	"external_write",
	"external_send",
	"destructive",
];

const CLASS_LABELS: Record<AgentToolSideEffectClass, string> = {
	destructive: "Destructive",
	external_draft: "Drafts",
	external_send: "Outbound sends",
	external_write: "External writes",
	internal_write: "Internal writes",
	read: "Read only",
};

function toolLocked(tool: ToolCatalogEntryWithAvailability): boolean {
	return tool.policyMode === "fixed" || FLOOR_CLASSES.has(tool.sideEffectClass);
}

// Default tool autonomy, grouped by side-effect class (web settings §10
// parity). Per-tool: always allow ⇄ ask for approval ⇄ block, with hard
// floors shown disabled.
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
	const groups = CLASS_ORDER.map((sideEffectClass) => ({
		sideEffectClass,
		tools: visibleTools.filter((tool) => tool.sideEffectClass === sideEffectClass),
	})).filter((group) => group.tools.length > 0);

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
						<Section
							description={
								FLOOR_CLASSES.has(group.sideEffectClass)
									? "Always needs your approval — this floor can’t be lifted."
									: undefined
							}
							key={group.sideEffectClass}
							title={CLASS_LABELS[group.sideEffectClass]}
						>
							<View style={styles.group}>
								{group.tools.map((tool) => {
									const locked = toolLocked(tool);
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
													<Text style={styles.lockedLabel}>Ask · locked</Text>
												) : (
													<SegmentedControl
														disabled={savingTool === tool.name}
														onChange={(decision) => void decide(tool, decision)}
														options={DECISIONS}
														value={current}
													/>
												)}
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
