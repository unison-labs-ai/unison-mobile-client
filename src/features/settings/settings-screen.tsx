import { router } from "expo-router";
import { ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { RowButton, RowGroup, Section } from "../../ui/components";
import { NavHeader } from "../../ui/nav-header";
import { colors, spacing } from "../../ui/theme";

// Settings hub, reached from the menu sheet. Automations are NOT here — they
// are a top-level destination (decisions.md MD-8 killed the "Routines" row).
export function SettingsScreen() {
	return (
		<SafeAreaView edges={["bottom"]} style={styles.safe}>
			<NavHeader title="Settings" />
			<ScrollView contentContainerStyle={styles.content}>
				<Section title="Account & data">
					<RowGroup>
						<RowButton
							onPress={() => router.push("/settings/account")}
							subtitle="Profile, session, device, and sign out."
							title="Account"
						/>
						<RowButton
							onPress={() => router.push("/settings/permissions")}
							subtitle="What the agent may do on its own, per tool."
							title="Permissions"
						/>
						<RowButton
							onPress={() => router.push("/settings/notifications")}
							subtitle="Which events reach you as push notifications."
							title="Notifications"
						/>
						<RowButton
							onPress={() => router.push("/settings/skills")}
							subtitle="Reusable instructions your assistant can load on demand."
							title="Skills"
						/>
						<RowButton
							onPress={() => router.push("/settings/privacy")}
							subtitle="Audio retention and ingestion preferences."
							title="Privacy"
						/>
						<RowButton
							onPress={() => router.push("/connections")}
							subtitle="Google, Slack, Linear, and GitHub."
							title="Connections"
						/>
					</RowGroup>
				</Section>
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
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
});
