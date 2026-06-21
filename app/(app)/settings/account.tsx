import { Alert, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../../../src/features/auth/auth-context";
import { Button, GroupRow, InfoPanel, RowGroup, Section } from "../../../src/ui/components";
import { NavHeader } from "../../../src/ui/nav-header";
import { colors, spacing } from "../../../src/ui/theme";

export default function AccountSettingsScreen() {
	const { bootstrap, device, error, refresh, session, signOut, status } = useAuth();
	const expiresAt = session?.expires_at
		? new Date(session.expires_at * 1000).toLocaleString()
		: "Unknown";

	return (
		<SafeAreaView edges={["bottom"]} style={styles.safe}>
			<NavHeader title="Account" />
			<ScrollView contentContainerStyle={styles.content}>
				{error ? <InfoPanel body={error} title="Account sync error" tone="warning" /> : null}
				<Section title="Profile">
					<RowGroup>
						<GroupRow title="Email" value={bootstrap?.profile.email ?? "Unknown"} />
						<GroupRow title="Display name" value={bootstrap?.profile.displayName ?? "Not set"} />
						<GroupRow title="Brain" value={bootstrap?.tenant.displayName ?? "Unknown"} />
						<GroupRow title="Status" value={status} />
					</RowGroup>
				</Section>
				<Section title="Session">
					<RowGroup>
						<GroupRow title="User" value={session?.user.id ?? "Unknown"} />
						<GroupRow title="Expires" value={expiresAt} />
					</RowGroup>
				</Section>
				<Section title="Device">
					<RowGroup>
						<GroupRow title="Registration" value={device ? "Registered" : "Pending"} />
						<GroupRow title="Name" value={device?.deviceName ?? "Not available"} />
						<GroupRow title="Push provider" value={device?.pushTokenProvider ?? "None"} />
						<GroupRow title="Last seen" value={device?.lastSeenAt ?? "Not available"} />
					</RowGroup>
				</Section>
				<Section>
					<Button onPress={refresh} variant="secondary">
						Refresh
					</Button>
					<Button
						onPress={() =>
							Alert.alert("Sign out?", undefined, [
								{ style: "cancel", text: "Stay signed in" },
								{ onPress: signOut, style: "destructive", text: "Sign out" },
							])
						}
						variant="danger"
					>
						Sign Out
					</Button>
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
