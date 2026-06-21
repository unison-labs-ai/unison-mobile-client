import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../../../src/features/auth/auth-context";
import { routeNotificationTarget } from "../../../src/features/notifications/routing";
import { openNotification } from "../../../src/lib/api";
import { InfoPanel } from "../../../src/ui/components";
import { NavHeader } from "../../../src/ui/nav-header";
import { colors, spacing } from "../../../src/ui/theme";
import { type } from "../../../src/ui/typography";

export default function NotificationDetailRedirect() {
	const { notificationId } = useLocalSearchParams<{ notificationId: string }>();
	const { session } = useAuth();
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;

		async function openTarget() {
			if (!session || !notificationId) {
				return;
			}

			setError(null);

			try {
				const response = await openNotification({
					notificationId,
					token: session.access_token,
				});

				if (!cancelled) {
					routeNotificationTarget(response.target, "replace");
				}
			} catch (openError) {
				if (!cancelled) {
					setError(openError instanceof Error ? openError.message : String(openError));
				}
			}
		}

		void openTarget();

		return () => {
			cancelled = true;
		};
	}, [notificationId, session]);

	return (
		<SafeAreaView edges={["bottom"]} style={styles.safe}>
			<NavHeader title="Notification" />
			<View style={styles.body}>
				{error ? (
					<InfoPanel body={error} title="Could not open notification" tone="warning" />
				) : (
					<View style={styles.loading}>
						<ActivityIndicator color={colors.inkSubtle} size="small" />
						<Text style={styles.bodyText}>Opening...</Text>
					</View>
				)}
			</View>
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	body: {
		flex: 1,
		padding: spacing.lg,
	},
	bodyText: {
		...type.small,
		color: colors.inkMuted,
	},
	loading: {
		alignItems: "center",
		flex: 1,
		gap: spacing.md,
		justifyContent: "center",
	},
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
});
