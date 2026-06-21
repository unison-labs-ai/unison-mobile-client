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
import { listAutomations, listAutomationTemplates, updateAutomation } from "./api";
import { automationModeLabel, triggerTypeLabel } from "./types";

function automationSubtitle(item: AutomationWithRelations): string {
	const trigger = item.triggers[0];
	const triggerLabel = trigger ? triggerTypeLabel(trigger.triggerType) : "Manual";

	return `${triggerLabel} · ${automationModeLabel(item.automation.mode)} · ${item.runStats.runCount24h} run(s) in 24h`;
}

// Seeds for the conversational create flow (decisions.md MD-6): adopting a
// template is a conversation, not a form — the agent does the setup.
function templateSeed(template: AutomationTemplate): string {
	return `Set up the "${template.name}" automation for me. ${template.description}`;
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

// The Automations surface (screens.md §4): monitor + remote control. Creation
// and structural editing are conversational — the composer seeds below — or on
// web; there is no form builder and no JSON import here.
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
	const [actionError, setActionError] = useState<string | null>(null);

	const automations = automationsQuery.data ?? [];
	const templates = templatesQuery.data ?? [];
	const loading = automationsQuery.loading || templatesQuery.loading;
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

	const installedTemplateKeys = new Set(
		automations
			.map((item) => item.automation.templateKey)
			.filter((key): key is string => Boolean(key)),
	);
	const availableTemplates = templates.filter(
		(template) => template.available && !installedTemplateKeys.has(template.key),
	);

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
					<>
						<Section title="Yours">
							{automations.length === 0 ? (
								<EmptyState
									body="An automation is a saved way to start a session — a trigger, a system prompt, and the tools the agent may use. Ask Unison to build one."
									title="No automations yet"
								/>
							) : (
								<RowGroup>
									{automations.map((item) => (
										<AutomationRow
											item={item}
											key={item.automation.id}
											onToggle={(enabled) => void toggle(item, enabled)}
											toggling={togglingId === item.automation.id}
										/>
									))}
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

						{availableTemplates.length > 0 ? (
							<Section
								description="Each template seeds a conversation; the agent sets it up with you."
								title="Start from a template"
							>
								<RowGroup>
									{availableTemplates.map((template) => (
										<Pressable
											accessibilityRole="button"
											key={template.key}
											onPress={() =>
												router.push({
													params: { seed: templateSeed(template), sessionId: "new" },
													pathname: "/sessions/[sessionId]",
												})
											}
											style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}
										>
											<View style={styles.rowText}>
												<Text numberOfLines={1} style={styles.rowTitle}>
													{template.name}
												</Text>
												<Text numberOfLines={2} style={styles.rowSubtitle}>
													{template.description}
												</Text>
											</View>
											<Text style={styles.templateAction}>Set up</Text>
										</Pressable>
									))}
								</RowGroup>
							</Section>
						) : null}
					</>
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
	templateAction: {
		...type.extrasmall,
		color: colors.inkSubtle,
	},
});
