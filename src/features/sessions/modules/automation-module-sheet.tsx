import type { AutomationDetailResponse } from "@unison/contracts";
import { router } from "expo-router";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { getAutomation } from "../../../lib/api";
import { BottomSheet } from "../../../ui/bottom-sheet";
import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { fontFamily, type } from "../../../ui/typography";
import { useAuth } from "../../auth/auth-context";
import {
	automationModeLabel,
	automationStatusLabel,
	triggerTypeLabel,
} from "../../automations/types";
import { AssistantMarkdown } from "../components/assistant-markdown";

// The automation module drawer: tapping the automation the agent just created or
// edited (from the artifacts sheet) slides this up over the chat to review its
// overview — status/mode, trigger, tools, prompt — with an "Open settings" deep
// link to the full detail page. Mirrors the web in-chat automation module.

export function AutomationModuleSheet({
	automationId,
	onClose,
	visible,
}: {
	automationId: string | null;
	onClose: () => void;
	visible: boolean;
}) {
	const { session } = useAuth();
	const token = session?.access_token ?? null;

	const [detail, setDetail] = useState<AutomationDetailResponse | null>(null);
	const [status, setStatus] = useState<"error" | "idle" | "loading">("idle");

	useEffect(() => {
		if (!visible || !automationId || !token) {
			return;
		}

		let cancelled = false;
		setStatus("loading");
		setDetail(null);

		getAutomation(token, automationId)
			.then((loaded) => {
				if (!cancelled) {
					setDetail(loaded);
					setStatus("idle");
				}
			})
			.catch(() => {
				if (!cancelled) {
					setStatus("error");
				}
			});

		return () => {
			cancelled = true;
		};
	}, [visible, automationId, token]);

	const automation = detail?.automation;
	const enabledTools = detail?.toolBindings.filter((binding) => binding.enabled) ?? [];
	const triggerLabel =
		!detail || detail.triggers.length === 0
			? "Manual only"
			: [...new Set(detail.triggers.map((trigger) => triggerTypeLabel(trigger.triggerType)))].join(
					" · ",
				);

	return (
		<BottomSheet onClose={onClose} title={automation?.name ?? "Automation"} visible={visible}>
			{status === "loading" ? (
				<View style={styles.fill}>
					<ActivityIndicator color={colors.inkSubtle} />
				</View>
			) : status === "error" || !detail || !automation ? (
				<View style={styles.fill}>
					<Text style={styles.errorText}>Couldn't load this automation.</Text>
				</View>
			) : (
				<ScrollView contentContainerStyle={styles.body} style={styles.scroll}>
					{automation.description ? (
						<Text style={styles.description}>{automation.description}</Text>
					) : null}

					<Section label="Status">
						<Text style={styles.value}>
							{`${automationStatusLabel(automation.status)} · ${automationModeLabel(automation.mode)}`}
						</Text>
					</Section>

					<Section label="When">
						<Text style={styles.value}>{triggerLabel}</Text>
					</Section>

					<Section label={`Tools (${enabledTools.length})`}>
						{enabledTools.map((binding) => (
							<Text key={binding.id} style={styles.toolRow}>
								{binding.displayGroup ? `${binding.displayGroup} · ` : ""}
								{binding.toolName.split(".").pop()}
							</Text>
						))}
					</Section>

					{automation.systemPrompt ? (
						<Section label="Prompt">
							<View style={styles.promptBox}>
								<AssistantMarkdown text={automation.systemPrompt} />
							</View>
						</Section>
					) : null}

					<Pressable
						accessibilityRole="button"
						onPress={() => {
							onClose();
							router.push(`/automations/${automation.id}`);
						}}
						style={({ pressed }) => [styles.settingsButton, pressed ? styles.pressed : null]}
					>
						<Text style={styles.settingsButtonText}>Open settings</Text>
					</Pressable>
				</ScrollView>
			)}
		</BottomSheet>
	);
}

function Section({ children, label }: { children: ReactNode; label: string }) {
	return (
		<View style={styles.section}>
			<Text style={styles.sectionLabel}>{label}</Text>
			{children}
		</View>
	);
}

const styles = StyleSheet.create({
	body: {
		gap: spacing.lg,
		paddingBottom: spacing.xl,
		paddingHorizontal: spacing.lg,
		paddingTop: spacing.xs,
	},
	description: {
		...type.small,
		color: colors.inkMuted,
	},
	errorText: {
		...type.small,
		color: colors.danger,
	},
	fill: {
		alignItems: "stretch",
		flex: 1,
		justifyContent: "center",
	},
	pressed: {
		opacity: opacity.pressed,
	},
	promptBox: {
		backgroundColor: colors.surfaceMuted,
		borderRadius: radii.md,
		padding: spacing.md,
	},
	scroll: {
		flex: 1,
	},
	section: {
		gap: spacing.xs,
	},
	sectionLabel: {
		...type.extrasmall,
		color: colors.inkSubtle,
		fontFamily: fontFamily.medium,
		textTransform: "uppercase",
	},
	settingsButton: {
		alignItems: "center",
		backgroundColor: colors.primarySoft,
		borderRadius: radii.md,
		justifyContent: "center",
		minHeight: 44,
		paddingHorizontal: spacing.md,
	},
	settingsButtonText: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	toolRow: {
		...type.small,
		color: colors.inkMuted,
	},
	value: {
		...type.body,
		color: colors.ink,
	},
});
