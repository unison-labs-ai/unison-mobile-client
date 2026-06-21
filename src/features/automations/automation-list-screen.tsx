import { mergeAutomationCatalog } from "@unison/client-core";
import type { AutomationTemplate, AutomationWithRelations } from "@unison/contracts";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import {
	ActivityIndicator,
	Pressable,
	RefreshControl,
	ScrollView,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useApiQuery } from "../../lib/query";
import { queryClient } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import { BOTTOM_BAR_CLEARANCE } from "../../ui/bottom-bar";
import { EmptyState, InfoPanel, RowGroup, Section } from "../../ui/components";
import { PageHeader } from "../../ui/page-header";
import { colors, opacity, radii, spacing } from "../../ui/theme";
import { Toggle } from "../../ui/toggle";
import { fontFamily, type } from "../../ui/typography";
import { useAuth } from "../auth/auth-context";
import {
	createAutomation,
	listAutomations,
	listAutomationTemplates,
	updateAutomation,
} from "./api";
import { automationModeLabel, triggerTypeLabel } from "./types";

function automationSubtitle(item: AutomationWithRelations): string {
	const trigger = item.triggers[0];
	const triggerLabel = trigger ? triggerTypeLabel(trigger.triggerType) : "Manual";

	return `${triggerLabel} · ${automationModeLabel(item.automation.mode)} · ${item.runStats.runCount24h} run(s) in 24h`;
}

// One automation row: tap navigates to the detail; the trailing toggle
// enables/disables in place (the phone is the remote control).
function AutomationRow({
	item,
	onToggle,
	toggling,
}: {
	item: AutomationWithRelations;
	onToggle(enabled: boolean): void;
	toggling: boolean;
}) {
	const enabled = item.automation.status === "enabled";

	return (
		<Pressable
			accessibilityRole="button"
			onPress={() => router.push(`/automations/${item.automation.id}`)}
			style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}
		>
			<View style={styles.rowText}>
				<Text numberOfLines={1} style={styles.rowTitle}>
					{item.automation.name}
				</Text>
				<Text numberOfLines={2} style={styles.rowSubtitle}>
					{automationSubtitle(item)}
				</Text>
			</View>
			<Toggle checked={enabled} disabled={toggling} onCheckedChange={onToggle} />
		</Pressable>
	);
}

// A pre-built default the user hasn't enabled yet. Flipping the toggle
// materializes a real automation from the template (instant API call).
function DefaultRow({
	template,
	onEnable,
	enabling,
}: {
	template: AutomationTemplate;
	onEnable(): void;
	enabling: boolean;
}) {
	return (
		<View style={styles.row}>
			<View style={styles.rowText}>
				<View style={styles.defaultTitleRow}>
					<Text numberOfLines={1} style={styles.rowTitle}>
						{template.name}
					</Text>
					<Text style={styles.defaultTag}>Default</Text>
				</View>
				<Text numberOfLines={2} style={styles.rowSubtitle}>
					{template.description}
				</Text>
			</View>
			<Toggle checked={false} disabled={enabling} onCheckedChange={() => onEnable()} />
		</View>
	);
}

// The Automations surface (screens.md §4): monitor + remote control. The list
// merges your real automations with the pre-built default automations you
// haven't enabled yet — flip a default's toggle to enable it instantly.
// Creation and structural editing of custom automations stay conversational.
export function AutomationListScreen() {
	const { session } = useAuth();
	const automationsQuery = useApiQuery(
		queryKeys.automations,
		useCallback((token: string) => listAutomations(token), []),
	);
	const templatesQuery = useApiQuery(
		queryKeys.automationTemplates,
		useCallback((token: string) => listAutomationTemplates(token), []),
	);
	const [togglingId, setTogglingId] = useState<string | null>(null);
	const [enablingKey, setEnablingKey] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);

	const automations = automationsQuery.data ?? [];
	const templates = templatesQuery.data ?? [];
	const catalog = mergeAutomationCatalog(automations, templates);
	// Show the spinner only on first load — keep the list visible during a
	// background refetch (main's perf tweak, applied to the merged list).
	const loading =
		(automationsQuery.loading && automationsQuery.data === null) ||
		(templatesQuery.loading && templatesQuery.data === null);
	const error = actionError ?? automationsQuery.error ?? templatesQuery.error;

	async function toggle(item: AutomationWithRelations, enabled: boolean) {
		if (!session || togglingId) {
			return;
		}

		setTogglingId(item.automation.id);
		setActionError(null);

		// Optimistic flip in the cache; an error reconciles against the server.
		queryClient.setQueryData<AutomationWithRelations[]>(queryKeys.automations, (current) =>
			(current ?? []).map((candidate) =>
				candidate.automation.id === item.automation.id
					? {
							...candidate,
							automation: {
								...candidate.automation,
								status: enabled ? "enabled" : "disabled",
							},
						}
					: candidate,
			),
		);

		try {
			await updateAutomation({
				automationId: item.automation.id,
				request: { status: enabled ? "enabled" : "disabled" },
				token: session.access_token,
			});
		} catch (toggleError) {
			setActionError(toggleError instanceof Error ? toggleError.message : String(toggleError));
			await queryClient.invalidateQueries({ queryKey: queryKeys.automations });
		} finally {
			setTogglingId(null);
		}
	}

	// Materialize a default template into a real, enabled automation.
	async function enableDefault(template: AutomationTemplate) {
		if (!session || enablingKey) {
			return;
		}

		setEnablingKey(template.key);
		setActionError(null);

		try {
			await createAutomation(session.access_token, {
				enabled: true,
				kind: "template",
				templateKey: template.key,
			});
			await queryClient.invalidateQueries({ queryKey: queryKeys.automations });
		} catch (enableError) {
			setActionError(enableError instanceof Error ? enableError.message : String(enableError));
		} finally {
			setEnablingKey(null);
		}
	}

	return (
		<SafeAreaView edges={[]} style={styles.safe}>
			<PageHeader title="Automations" />
			<ScrollView
				contentContainerStyle={styles.content}
				refreshControl={
					<RefreshControl
						onRefresh={() => {
							void automationsQuery.refresh();
							void templatesQuery.refresh();
						}}
						refreshing={false}
						tintColor={colors.inkSubtle}
					/>
				}
				showsVerticalScrollIndicator={false}
			>
				{error ? <InfoPanel body={error} title="Automation error" tone="warning" /> : null}
				{loading ? (
					<View style={styles.loading}>
						<ActivityIndicator color={colors.inkSubtle} size="small" />
					</View>
				) : (
					<Section title="Your automations">
						{catalog.length === 0 ? (
							<EmptyState
								body="An automation is a saved way to start a session — a trigger, a system prompt, and the tools the agent may use. Ask Unison to build one."
								title="No automations yet"
							/>
						) : (
							<RowGroup>
								{catalog.map((entry) =>
									entry.kind === "real" ? (
										<AutomationRow
											item={entry.automation}
											key={entry.automation.automation.id}
											onToggle={(enabled) => void toggle(entry.automation, enabled)}
											toggling={togglingId === entry.automation.automation.id}
										/>
									) : (
										<DefaultRow
											enabling={enablingKey === entry.template.key}
											key={`template:${entry.template.key}`}
											onEnable={() => void enableDefault(entry.template)}
											template={entry.template}
										/>
									),
								)}
							</RowGroup>
						)}
						<Pressable
							accessibilityRole="button"
							onPress={() =>
								router.push({
									params: { seed: "Create an automation that ", sessionId: "new" },
									pathname: "/sessions/[sessionId]",
								})
							}
							style={({ pressed }) => [styles.newButton, pressed ? styles.pressed : null]}
						>
							<Text style={styles.newButtonText}>New automation — ask Unison to build it</Text>
						</Pressable>
					</Section>
				)}
			</ScrollView>
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	content: {
		gap: spacing.lg,
		padding: spacing.lg,
		paddingBottom: BOTTOM_BAR_CLEARANCE,
		paddingTop: spacing.sm,
	},
	defaultTag: {
		...type.extrasmall,
		backgroundColor: colors.primarySoft,
		borderRadius: radii.sm,
		color: colors.inkSubtle,
		overflow: "hidden",
		paddingHorizontal: 6,
		paddingVertical: 1,
	},
	defaultTitleRow: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.xs,
	},
	loading: {
		alignItems: "center",
		paddingVertical: spacing.xl,
	},
	newButton: {
		alignItems: "center",
		backgroundColor: colors.primarySoft,
		borderRadius: radii.md,
		justifyContent: "center",
		minHeight: 44,
		marginTop: spacing.sm,
		paddingHorizontal: spacing.md,
	},
	newButtonText: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	pressed: {
		opacity: opacity.pressed,
	},
	row: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.md,
		justifyContent: "space-between",
		minHeight: 56,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	rowPressed: {
		backgroundColor: colors.primarySoft,
	},
	rowSubtitle: {
		...type.small,
		color: colors.inkMuted,
	},
	rowText: {
		flex: 1,
		gap: 2,
	},
	rowTitle: {
		...type.body,
		color: colors.ink,
	},
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
});
