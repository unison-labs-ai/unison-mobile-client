import type { Connection } from "@unison/contracts";
import { useCallback } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { connectionProviders } from "../../../src/features/connections/connections";
import { listConnections } from "../../../src/lib/api";
import { useApiQuery } from "../../../src/lib/query";
import { queryKeys } from "../../../src/lib/query-keys";
import {
	Button,
	EmptyState,
	InfoPanel,
	RowButton,
	RowGroup,
	Section,
} from "../../../src/ui/components";
import { NavHeader } from "../../../src/ui/nav-header";
import { colors, spacing } from "../../../src/ui/theme";

function statusLabel(connection: Connection | null): string {
	if (!connection) {
		return "Unknown";
	}

	if (connection.status === "not_connected") {
		return "Not connected";
	}

	const text = connection.status.replaceAll("_", " ");

	return text.charAt(0).toUpperCase() + text.slice(1);
}

export default function ConnectionsIndexScreen() {
	const {
		data: connectionsData,
		error,
		loading,
		refresh,
	} = useApiQuery(
		queryKeys.connections,
		useCallback((token: string) => listConnections(token), []),
	);
	const connections = connectionsData ?? [];

	const connectedCount = connections.filter(
		(connection) => connection.status === "connected",
	).length;

	return (
		<SafeAreaView edges={["bottom"]} style={styles.safe}>
			<NavHeader title="Connections" />
			<ScrollView contentContainerStyle={styles.content}>
				{error ? <InfoPanel body={error} title="Connection error" tone="warning" /> : null}
				{loading ? (
					<View style={styles.loading}>
						<ActivityIndicator color={colors.inkSubtle} size="small" />
					</View>
				) : (
					<>
						<Section title="Sources">
							<RowGroup>
								{connectionProviders.map((provider) => {
									const connection =
										connections.find((item) => item.provider === provider.provider) ?? null;

									return (
										<RowButton
											href={provider.href}
											key={provider.provider}
											meta={statusLabel(connection)}
											subtitle={connection?.email ?? provider.description}
											title={provider.label}
										/>
									);
								})}
							</RowGroup>
						</Section>
						{connectedCount === 0 ? (
							<EmptyState
								body="Google workspace access is requested during sign-in."
								title="No connected sources"
							/>
						) : null}
						<Section>
							<Button onPress={() => void refresh()} variant="secondary">
								Refresh
							</Button>
						</Section>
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
