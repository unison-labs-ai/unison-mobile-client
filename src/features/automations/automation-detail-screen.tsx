import { automationMentionToken } from "@unison/client-core";
import type {
	AutomationActionResponse,
	AutomationDetailResponse,
	AutomationInvocation,
	AutomationSettingField,
	AutomationWithRelations,
} from "@unison/contracts";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
	ActivityIndicator,
	Alert,
	Pressable,
	ScrollView,
	StyleSheet,
	Text,
	TextInput,
	View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApiQuery } from "../../lib/query";
import { queryClient } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import { Chip } from "../../ui/chip";
import {
	Button,
	EmptyState,
	GroupRow,
	InfoPanel,
	Pill,
	RowGroup,
	Section,
} from "../../ui/components";
import { NavHeader } from "../../ui/nav-header";
import { SegmentedControl } from "../../ui/segmented-control";
import { colors, opacity, radii, spacing } from "../../ui/theme";
import { Toggle } from "../../ui/toggle";
import { fontFamily, type } from "../../ui/typography";
import { useAuth } from "../auth/auth-context";
import { formatWhen } from "../home/feed-format";
import { getAutomation, runAutomation, updateAutomation, updateAutomationSettings } from "./api";
import { automationModeLabel, triggerTypeLabel } from "./types";

type DetailTab = "info" | "sessions" | "settings";

const TABS: readonly { label: string; value: DetailTab }[] = [
	{ label: "Sessions", value: "sessions" },
	{ label: "Settings", value: "settings" },
	{ label: "Info", value: "info" },
];

function invocationWhen(invocation: AutomationInvocation): string {
	return formatWhen(invocation.startedAt ?? invocation.createdAt);
}

function invocationDuration(invocation: AutomationInvocation): string | null {
	if (!invocation.startedAt || !invocation.finishedAt) {
		return null;
	}

	const ms = new Date(invocation.finishedAt).getTime() - new Date(invocation.startedAt).getTime();

	if (!Number.isFinite(ms) || ms < 0) {
		return null;
	}

	const seconds = Math.round(ms / 1000);

	return seconds >= 60 ? `${Math.round(seconds / 60)}m` : `${seconds}s`;
}

function invocationStatus(invocation: AutomationInvocation): {
	label: string;
	tone: "default" | "warning";
} {
	const status = invocation.runSummary?.status ?? invocation.status;
	const warning = status === "failed" || status === "approval_needed";

	return { label: status.replaceAll("_", " "), tone: warning ? "warning" : "default" };
}

// String form of a preference value for text-based inputs.
function fieldText(value: unknown, field?: AutomationSettingField): string {
	if (value === null || value === undefined) {
		return "";
	}

	if (field && isJsonEditableField(field) && typeof value === "object") {
		return JSON.stringify(value, null, 2);
	}

	if (Array.isArray(value)) {
		return value.map((item) => String(item)).join(", ");
	}

	if (typeof value === "object") {
		return JSON.stringify(value);
	}

	return String(value);
}

function isListField(field: AutomationSettingField): boolean {
	return (
		field.type === "chip_list" || field.type === "multi_select" || field.type === "string_list"
	);
}

function isTextEditableField(field: AutomationSettingField): boolean {
	return (
		field.type === "text" ||
		field.type === "string" ||
		field.type === "textarea" ||
		field.type === "number" ||
		field.type === "time" ||
		field.type === "timezone" ||
		field.type === "day_of_week"
	);
}

function isJsonEditableField(field: AutomationSettingField): boolean {
	return (
		field.type === "json" ||
		field.type === "output_destination" ||
		field.type === "relative_duration" ||
		field.type === "repeated_object"
	);
}

// One preference control. Booleans toggle, selects chip-pick, text-ish types
// edit inline, lists edit comma-separated, and structured values edit as JSON.
function PreferenceField({
	field,
	onChange,
	value,
}: {
	field: AutomationSettingField;
	onChange(next: unknown): void;
	value: unknown;
}) {
	if (field.type === "boolean") {
		return (
			<GroupRow description={field.description} title={field.label}>
				<Toggle
					accessibilityLabel={field.label}
					checked={value === true}
					onCheckedChange={(checked) => onChange(checked)}
				/>
			</GroupRow>
		);
	}

	if (field.type === "select" && field.options && field.options.length > 0) {
		return (
			<View style={styles.fieldBlock}>
				<Text style={styles.fieldLabel}>{field.label}</Text>
				{field.description ? (
					<Text style={styles.fieldDescription}>{field.description}</Text>
				) : null}
				<View style={styles.fieldChips}>
					{field.options.map((option) => (
						<Chip
							key={String(option.value)}
							label={option.label}
							onPress={() => onChange(option.value)}
							selected={value === option.value}
						/>
					))}
				</View>
			</View>
		);
	}

	if (isTextEditableField(field) || isListField(field) || isJsonEditableField(field)) {
		return (
			<View style={styles.fieldBlock}>
				<Text style={styles.fieldLabel}>{field.label}</Text>
				{field.description ? (
					<Text style={styles.fieldDescription}>{field.description}</Text>
				) : null}
				<TextInput
					autoCapitalize="none"
					keyboardType={field.type === "number" ? "numeric" : "default"}
					multiline={field.type === "textarea" || isJsonEditableField(field)}
					onChangeText={(text) => {
						if (field.type === "number") {
							const parsed = Number(text);
							onChange(text.trim() === "" ? null : Number.isFinite(parsed) ? parsed : text);
							return;
						}

						if (isJsonEditableField(field)) {
							try {
								onChange(text.trim() === "" ? null : JSON.parse(text));
							} catch {
								onChange(text);
							}
							return;
						}

						if (isListField(field)) {
							onChange(
								text
									.split(",")
									.map((item) => item.trim())
									.filter((item) => item.length > 0),
							);
							return;
						}

						onChange(text);
					}}
					placeholder={field.placeholder}
					placeholderTextColor={colors.inkSubtle}
					style={[
						styles.fieldInput,
						field.type === "textarea" || isJsonEditableField(field) ? styles.fieldInputTall : null,
					]}
					defaultValue={fieldText(value, field)}
				/>
			</View>
		);
	}

	return (
		<GroupRow description={field.description} title={field.label} value={fieldText(value, field)} />
	);
}

// The automation detail (screens.md §4): monitor + remote control. Sessions
// (runs are sessions), Settings (preferences editable; structure read-only),
// Info (facts, memories, archive). Structural edits route through the
// assistant or web — never a form here.
export function AutomationDetailScreen({ automationId }: { automationId: string }) {
	const { session } = useAuth();
	const detailQuery = useApiQuery(
		queryKeys.automation(automationId),
		useCallback((token: string) => getAutomation(token, automationId), [automationId]),
	);
	const [tab, setTab] = useState<DetailTab>("sessions");
	const [actionError, setActionError] = useState<string | null>(null);
	const [message, setMessage] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [preferenceDraft, setPreferenceDraft] = useState<Record<string, unknown>>({});
	const [savingPreferences, setSavingPreferences] = useState(false);

	const detail = detailQuery.data;
	const loading = detailQuery.loading;
	const error = actionError ?? detailQuery.error;

	// Seed the editable preference draft from the loaded automation, re-seeding
	// only when the saved version changes — so a background revalidation never
	// clobbers in-progress edits.
	const settingsVersion = detail?.automation.version;
	// biome-ignore lint/correctness/useExhaustiveDependencies: re-seed is keyed on the saved version, not every `detail` identity.
	useEffect(() => {
		if (detail) {
			setPreferenceDraft({ ...detail.automation.settingsValues });
		}
	}, [detail?.automation.id, settingsVersion]);

	function patchAutomationCaches(next: AutomationActionResponse) {
		queryClient.setQueryData<AutomationDetailResponse>(
			queryKeys.automation(automationId),
			(current) => {
				if (!current) {
					return current;
				}

				return {
					...current,
					automation: next.automation,
					integrationHealth: next.integrationHealth ?? current.integrationHealth,
					runStats: next.runStats,
					toolBindings: next.toolBindings,
					triggers: next.triggers,
				};
			},
		);
		queryClient.setQueryData<AutomationWithRelations[]>(queryKeys.automations, (current) =>
			current
				? current.map((item) =>
						item.automation.id === next.automation.id
							? {
									automation: next.automation,
									runStats: next.runStats,
									toolBindings: next.toolBindings,
									triggers: next.triggers,
								}
							: item,
					)
				: current,
		);
	}

	async function runNow() {
		if (!session || busy) {
			return;
		}

		setBusy(true);
		setActionError(null);
		setMessage(null);

		try {
			const invocation = await runAutomation(session.access_token, automationId);
			queryClient.setQueryData<AutomationDetailResponse>(
				queryKeys.automation(automationId),
				(current) =>
					current
						? {
								...current,
								recentInvocations: [invocation, ...current.recentInvocations].slice(0, 10),
							}
						: current,
			);
			setMessage("Starting a session — it will appear under Sessions once it begins.");
			void detailQuery.refresh();
		} catch (runError) {
			setActionError(runError instanceof Error ? runError.message : String(runError));
		} finally {
			setBusy(false);
		}
	}

	async function toggleEnabled(enabled: boolean) {
		if (!session || !detail || busy) {
			return;
		}

		setBusy(true);
		setActionError(null);

		try {
			const updated = await updateAutomation({
				automationId,
				request: { status: enabled ? "enabled" : "disabled" },
				token: session.access_token,
			});
			patchAutomationCaches(updated);
		} catch (toggleError) {
			setActionError(toggleError instanceof Error ? toggleError.message : String(toggleError));
		} finally {
			setBusy(false);
		}
	}

	function editWithAssistant() {
		if (!detail) {
			return;
		}

		// Seed the composer with this automation's mention token, mirroring web's
		// "Edit with assistant" — the agent applies the edits to the exact one.
		router.push({
			params: {
				seed: `Update ${automationMentionToken({
					id: detail.automation.id,
					name: detail.automation.name,
				})}: `,
				sessionId: "new",
			},
			pathname: "/sessions/[sessionId]",
		});
	}

	function confirmArchive() {
		if (!detail) {
			return;
		}

		Alert.alert(
			"Archive this automation?",
			"It stops running and leaves your list. Past sessions stay in Activity.",
			[
				{ style: "cancel", text: "Keep" },
				{
					onPress: () => {
						void (async () => {
							if (!session) {
								return;
							}

							setBusy(true);

							try {
								await updateAutomation({
									automationId,
									request: { status: "archived" },
									token: session.access_token,
								});
								void queryClient.invalidateQueries({ queryKey: queryKeys.automations });
								router.back();
							} catch (archiveError) {
								setActionError(
									archiveError instanceof Error ? archiveError.message : String(archiveError),
								);
								setBusy(false);
							}
						})();
					},
					style: "destructive",
					text: "Archive",
				},
			],
		);
	}

	async function savePreferences() {
		if (!session || !detail || savingPreferences) {
			return;
		}

		setSavingPreferences(true);
		setActionError(null);
		setMessage(null);

		try {
			const updated = await updateAutomationSettings({
				automationId,
				request: { settingsValues: preferenceDraft },
				token: session.access_token,
			});
			patchAutomationCaches(updated);
			setMessage("Preferences saved.");
		} catch (saveError) {
			setActionError(saveError instanceof Error ? saveError.message : String(saveError));
		} finally {
			setSavingPreferences(false);
		}
	}

	const automation = detail?.automation ?? null;
	const enabled = automation?.status === "enabled";
	const fields = automation?.settingsSchema.fields ?? [];
	const preferencesDirty =
		automation !== null &&
		JSON.stringify(preferenceDraft) !== JSON.stringify(automation.settingsValues);
	const unhealthy = (detail?.integrationHealth ?? []).filter((item) => !item.healthy);

	return (
		<SafeAreaView edges={["bottom"]} style={styles.safe}>
			<NavHeader title={automation?.name ?? "Automation"} />
			<ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
				{error ? <InfoPanel body={error} title="Automation error" tone="warning" /> : null}
				{message ? <InfoPanel body={message} title="Done" /> : null}
				{loading || !detail || !automation ? (
					<View style={styles.loading}>
						<ActivityIndicator color={colors.inkSubtle} size="small" />
					</View>
				) : (
					<>
						<View style={styles.headerBlock}>
							<View style={styles.headerRow}>
								<View style={styles.headerText}>
									<Text style={styles.headerCaption}>
										{enabled
											? "Enabled"
											: automation.status === "archived"
												? "Archived"
												: "Disabled"}
										{" · "}
										{automationModeLabel(automation.mode)}
									</Text>
									{automation.description ? (
										<Text numberOfLines={3} style={styles.headerDescription}>
											{automation.description}
										</Text>
									) : null}
								</View>
								<Toggle
									accessibilityLabel="Enabled"
									checked={enabled}
									disabled={busy || automation.status === "archived"}
									onCheckedChange={(next) => void toggleEnabled(next)}
								/>
							</View>
							<View style={styles.actionsRow}>
								<Button disabled={busy} onPress={() => void runNow()} size="sm" variant="secondary">
									Run now
								</Button>
								<Button disabled={busy} onPress={editWithAssistant} size="sm" variant="subtle">
									Edit with assistant
								</Button>
							</View>
						</View>

						{unhealthy.map((item) => (
							<Pressable key={item.provider} onPress={() => router.push("/connections")}>
								<InfoPanel
									body={item.reason ?? `Reconnect ${item.label} to keep this automation working.`}
									title={`Not connected — ${item.label}`}
									tone="warning"
								/>
							</Pressable>
						))}

						<SegmentedControl onChange={setTab} options={TABS} value={tab} />

						{tab === "sessions" ? (
							detail.recentInvocations.length === 0 ? (
								<EmptyState
									body="When this automation fires, each run shows up here as a session."
									title="No runs yet"
								/>
							) : (
								<RowGroup>
									{detail.recentInvocations.map((invocation) => {
										const status = invocationStatus(invocation);
										const duration = invocationDuration(invocation);
										const subtitle = [
											invocation.triggerType ? triggerTypeLabel(invocation.triggerType) : "Manual",
											duration,
										]
											.filter(Boolean)
											.join(" · ");

										return (
											<Pressable
												accessibilityRole="button"
												disabled={!invocation.sessionId}
												key={invocation.id}
												onPress={() =>
													invocation.sessionId
														? router.push(`/sessions/${invocation.sessionId}`)
														: undefined
												}
												style={({ pressed }) => [
													styles.invocationRow,
													pressed && invocation.sessionId ? styles.rowPressed : null,
												]}
											>
												<View style={styles.invocationText}>
													<Text style={styles.invocationTitle}>{invocationWhen(invocation)}</Text>
													<Text numberOfLines={1} style={styles.invocationSubtitle}>
														{subtitle}
													</Text>
													{invocation.errorSummary ? (
														<Text numberOfLines={2} style={styles.invocationError}>
															{invocation.errorSummary}
														</Text>
													) : null}
												</View>
												<Pill tone={status.tone} value={status.label} />
											</Pressable>
										);
									})}
								</RowGroup>
							)
						) : null}

						{tab === "settings" ? (
							<>
								{fields.length > 0 ? (
									<Section
										description="Preference values are editable here; saving keeps the automation's structure unchanged."
										title="Preferences"
									>
										<RowGroup>
											{fields
												.filter((field) => !field.advanced)
												.map((field) => (
													<PreferenceField
														field={field}
														key={field.key}
														onChange={(next) =>
															setPreferenceDraft((current) => ({
																...current,
																[field.key]: next,
															}))
														}
														value={preferenceDraft[field.key] ?? field.default}
													/>
												))}
										</RowGroup>
										{preferencesDirty ? (
											<Button disabled={savingPreferences} onPress={() => void savePreferences()}>
												{savingPreferences ? "Saving…" : "Save preferences"}
											</Button>
										) : null}
									</Section>
								) : null}

								<Section
									description="Structure is read-only on the phone — use Edit with assistant, or the web workbench."
									title="Triggers"
								>
									{detail.triggers.length === 0 ? (
										<EmptyState body="This automation only runs manually." title="No triggers" />
									) : (
										<RowGroup>
											{detail.triggers.map((trigger) => (
												<GroupRow
													description={triggerTypeLabel(trigger.triggerType)}
													key={trigger.id}
													title={trigger.displayName ?? triggerTypeLabel(trigger.triggerType)}
													value={trigger.enabled ? "On" : "Off"}
												/>
											))}
										</RowGroup>
									)}
								</Section>

								<Section title="Tools">
									{detail.toolBindings.length === 0 ? (
										<EmptyState body="No tools are bound to this automation." title="No tools" />
									) : (
										<RowGroup>
											{detail.toolBindings.map((binding) => (
												<GroupRow
													description={
														binding.unavailableReason ??
														`${binding.sideEffectClass.replaceAll("_", " ")}${
															binding.permissionOverride
																? ` · ${binding.permissionOverride.replaceAll("_", " ")}`
																: ""
														}`
													}
													key={binding.id}
													title={binding.toolName}
													value={binding.enabled ? "On" : "Off"}
												/>
											))}
										</RowGroup>
									)}
								</Section>

								{automation.systemPrompt ? (
									<Section title="System prompt">
										<View style={styles.systemPrompt}>
											<Text numberOfLines={12} style={styles.systemPromptText}>
												{automation.systemPrompt}
											</Text>
										</View>
									</Section>
								) : null}
							</>
						) : null}

						{tab === "info" ? (
							<>
								<Section title="About">
									<RowGroup>
										<GroupRow title="Mode" value={automationModeLabel(automation.mode)} />
										{automation.templateKey ? (
											<GroupRow title="Template" value={automation.templateKey} />
										) : null}
										<GroupRow title="Version" value={`v${automation.version}`} />
										<GroupRow
											title="Created"
											value={new Date(automation.createdAt).toLocaleDateString()}
										/>
										<GroupRow
											title="Last run"
											value={
												detail.runStats.lastRunAt ? formatWhen(detail.runStats.lastRunAt) : "Never"
											}
										/>
										<GroupRow
											title="Activity"
											value={`${detail.runStats.runCount24h} in 24h · ${detail.runStats.runCount7d} in 7d`}
										/>
									</RowGroup>
								</Section>

								{detail.memories.length > 0 ? (
									<Section
										description="Context this automation has accumulated; the agent maintains it."
										title="Memories"
									>
										<RowGroup>
											{detail.memories.map((memory) => (
												<View key={memory.id} style={styles.memoryRow}>
													<Text style={styles.memoryText}>{memory.content}</Text>
												</View>
											))}
										</RowGroup>
									</Section>
								) : null}

								<Section>
									<Button disabled={busy} onPress={confirmArchive} variant="danger">
										Archive automation
									</Button>
								</Section>
							</>
						) : null}
					</>
				)}
			</ScrollView>
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	actionsRow: {
		flexDirection: "row",
		gap: spacing.sm,
	},
	content: {
		gap: spacing.lg,
		padding: spacing.lg,
		paddingBottom: spacing.xl,
	},
	fieldBlock: {
		gap: spacing.xs,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	fieldChips: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: spacing.xs,
	},
	fieldDescription: {
		...type.extrasmall,
		color: colors.inkMuted,
	},
	fieldInput: {
		backgroundColor: colors.surface,
		borderColor: colors.border,
		borderRadius: radii.md,
		borderWidth: 1,
		color: colors.ink,
		fontFamily: fontFamily.regular,
		fontSize: 14,
		minHeight: 40,
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.xs,
	},
	fieldInputTall: {
		minHeight: 88,
		textAlignVertical: "top",
	},
	fieldLabel: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	headerBlock: {
		gap: spacing.md,
	},
	headerCaption: {
		...type.small,
		color: colors.inkMuted,
		fontFamily: fontFamily.medium,
	},
	headerDescription: {
		...type.small,
		color: colors.inkSubtle,
	},
	headerRow: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.md,
		justifyContent: "space-between",
	},
	headerText: {
		flex: 1,
		gap: 2,
	},
	systemPrompt: {
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.lg,
		borderWidth: 1,
		padding: spacing.md,
	},
	systemPromptText: {
		...type.small,
		color: colors.inkMuted,
	},
	invocationError: {
		...type.extrasmall,
		color: colors.danger,
	},
	invocationRow: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.md,
		justifyContent: "space-between",
		minHeight: 56,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	invocationSubtitle: {
		...type.small,
		color: colors.inkMuted,
	},
	invocationText: {
		flex: 1,
		gap: 2,
	},
	invocationTitle: {
		...type.body,
		color: colors.ink,
	},
	loading: {
		alignItems: "center",
		paddingVertical: spacing.xl,
	},
	memoryRow: {
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	memoryText: {
		...type.small,
		color: colors.inkMuted,
	},
	rowPressed: {
		backgroundColor: colors.primarySoft,
	},
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
	pressed: {
		opacity: opacity.pressed,
	},
});
