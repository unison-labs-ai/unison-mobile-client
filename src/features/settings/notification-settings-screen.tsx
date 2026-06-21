import type { NotificationPreference } from "@unison/contracts";
import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { listNotificationPreferences, updateNotificationPreference } from "../../lib/api";
import { useApiQuery } from "../../lib/query";
import { queryClient } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import { EmptyState, GroupRow, InfoPanel, RowGroup, Section } from "../../ui/components";
import { NavHeader } from "../../ui/nav-header";
import { colors, spacing } from "../../ui/theme";
import { Toggle } from "../../ui/toggle";
import { useAuth } from "../auth/auth-context";

function categoryLabel(preference: NotificationPreference): string {
	if (preference.eventCategory === "all") {
		return "All notifications";
	}

	const words = preference.eventCategory.replaceAll(/[._-]/g, " ");

	return words.charAt(0).toUpperCase() + words.slice(1);
}

// Flat notification preference toggles (web settings §10 parity; Town
// converged on a handful of flat controls — same spirit).
export function NotificationSettingsScreen() {
	const { session } = useAuth();
	const [error, setError] = useState<string | null>(null);
	const [savingKey, setSavingKey] = useState<string | null>(null);

	const preferences = useApiQuery(
		queryKeys.notificationPreferences,
		useCallback(async (token: string) => listNotificationPreferences(token), []),
	);

	async function toggle(preference: NotificationPreference, enabled: boolean) {
		if (!session || savingKey) {
			return;
		}

		const key = `${preference.channel}:${preference.eventCategory}`;

		setSavingKey(key);
		setError(null);

		try {
			const next = await updateNotificationPreference({
				request: {
					channel: preference.channel,
					enabled,
					eventCategory: preference.eventCategory,
				},
				token: session.access_token,
			});
			queryClient.setQueryData<NotificationPreference[]>(
				queryKeys.notificationPreferences,
				(current) => {
					const preferences = current ?? [];
					const replaced = preferences.map((item) =>
						item.channel === next.channel && item.eventCategory === next.eventCategory
							? next
							: item,
					);

					return replaced.some(
						(item) => item.channel === next.channel && item.eventCategory === next.eventCategory,
					)
						? replaced
						: [...replaced, next];
				},
			);
		} catch (saveError) {
			setError(saveError instanceof Error ? saveError.message : String(saveError));
		} finally {
			setSavingKey(null);
		}
	}

	const items = preferences.data ?? [];

	return (
		<SafeAreaView edges={["bottom"]} style={styles.safe}>
			<NavHeader title="Notifications" />
			<ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
				{error ? <InfoPanel body={error} title="Couldn’t save" tone="warning" /> : null}
				{preferences.error ? (
					<InfoPanel body={preferences.error} title="Couldn’t load preferences" tone="warning" />
				) : null}
				{preferences.loading && items.length === 0 ? (
					<View style={styles.loading}>
						<ActivityIndicator color={colors.inkSubtle} size="small" />
					</View>
				) : items.length === 0 ? (
					<EmptyState
						body="Push notification preferences will show up here once the first notification is sent."
						title="No preferences yet"
					/>
				) : (
					<Section title="Push">
						<RowGroup>
							{items.map((preference) => {
								const key = `${preference.channel}:${preference.eventCategory}`;

								return (
									<GroupRow key={key} title={categoryLabel(preference)}>
										<Toggle
											accessibilityLabel={categoryLabel(preference)}
											checked={preference.enabled}
											disabled={savingKey === key}
											onCheckedChange={(enabled) => void toggle(preference, enabled)}
										/>
									</GroupRow>
								);
							})}
						</RowGroup>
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
		paddingBottom: spacing.xl,
	},
	loading: {
		alignItems: "center",
		paddingVertical: spacing.xl,
	},
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
});
