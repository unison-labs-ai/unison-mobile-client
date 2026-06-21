import type { PrivacySettings, PrivacySettingsUpdateRequest } from "@unison/contracts";
import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../../../src/features/auth/auth-context";
import { rawAudioRetentionOptions } from "../../../src/features/settings/settings";
import { getPrivacySettings, updatePrivacySettings } from "../../../src/lib/api";
import { useApiQuery } from "../../../src/lib/query";
import { queryClient } from "../../../src/lib/query-client";
import { queryKeys } from "../../../src/lib/query-keys";
import { GroupRow, InfoPanel, RowGroup, Section } from "../../../src/ui/components";
import { NavHeader } from "../../../src/ui/nav-header";
import { SegmentedControl } from "../../../src/ui/segmented-control";
import { colors, spacing } from "../../../src/ui/theme";
import { Toggle } from "../../../src/ui/toggle";

export default function PrivacySettingsScreen() {
	const { session } = useAuth();
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const privacy = useApiQuery(
		queryKeys.privacySettings,
		useCallback((token: string) => getPrivacySettings(token), []),
	);
	const settings = privacy.data;

	async function save(update: PrivacySettingsUpdateRequest) {
		if (!session) {
			return;
		}

		setSaving(true);
		setError(null);

		try {
			const next = await updatePrivacySettings(session.access_token, update);
			queryClient.setQueryData<PrivacySettings>(queryKeys.privacySettings, next);
		} catch (saveError) {
			setError(saveError instanceof Error ? saveError.message : String(saveError));
		} finally {
			setSaving(false);
		}
	}

	return (
		<SafeAreaView edges={["bottom"]} style={styles.safe}>
			<NavHeader title="Privacy" />
			<ScrollView contentContainerStyle={styles.content}>
				{error ? <InfoPanel body={error} title="Privacy error" tone="warning" /> : null}
				{privacy.error ? (
					<InfoPanel body={privacy.error} title="Privacy error" tone="warning" />
				) : null}
				{privacy.loading && !settings ? (
					<View style={styles.loading}>
						<ActivityIndicator color={colors.inkSubtle} size="small" />
					</View>
				) : settings ? (
					<>
						<Section title="Raw Audio">
							<SegmentedControl
								disabled={saving}
								onChange={(value) => save({ rawAudioRetention: value })}
								options={rawAudioRetentionOptions}
								value={settings.rawAudioRetention}
							/>
						</Section>

						<Section title="Preferences">
							<RowGroup>
								<GroupRow
									description="Processed transcript text in the personal brain."
									title="Store transcripts"
								>
									<Toggle
										checked={settings.storeTranscripts}
										disabled={saving}
										onCheckedChange={(value) => save({ storeTranscripts: value })}
									/>
								</GroupRow>
								<GroupRow
									description="Read-only sources may create source events."
									title="Connector ingestion"
								>
									<Toggle
										checked={settings.allowConnectorIngestion}
										disabled={saving}
										onCheckedChange={(value) => save({ allowConnectorIngestion: value })}
									/>
								</GroupRow>
								<GroupRow
									description="AI summaries may be used for notification bodies."
									title="AI notification summaries"
								>
									<Toggle
										checked={settings.allowAiNotificationSummaries}
										disabled={saving}
										onCheckedChange={(value) => save({ allowAiNotificationSummaries: value })}
									/>
								</GroupRow>
								<GroupRow
									description="Show descriptive source content in phone notification previews."
									title="Notification previews"
								>
									<Toggle
										checked={settings.showNotificationContentPreviews}
										disabled={saving}
										onCheckedChange={(value) => save({ showNotificationContentPreviews: value })}
									/>
								</GroupRow>
							</RowGroup>
						</Section>
					</>
				) : (
					<InfoPanel
						body="No privacy settings were returned by the API."
						title="Privacy"
						tone="warning"
					/>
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
