import type { Connection } from "@unison/contracts";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { connectProvider, disconnectProvider, listConnections } from "../../lib/api";
import { useApiQuery } from "../../lib/query";
import { queryClient } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import { Button, GroupRow, InfoPanel, Pill, RowGroup, Section } from "../../ui/components";
import { NavHeader } from "../../ui/nav-header";
import { colors, spacing } from "../../ui/theme";
import { type } from "../../ui/typography";
import { useAuth } from "../auth/auth-context";
import { type ConnectionProvider, connectionLabel } from "./connections";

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

function formatWhen(value: string | null | undefined): string {
	if (!value) {
		return "Never";
	}

	const date = new Date(value);

	if (Number.isNaN(date.getTime())) {
		return "Never";
	}

	return date.toLocaleString(undefined, {
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		month: "short",
	});
}

function countLabel(count: number, singular: string, plural = `${singular}s`): string {
	return `${count} ${count === 1 ? singular : plural}`;
}

function queueLabel(connection: Connection | null): string {
	const health = connection?.health;

	if (!health) {
		return "Unknown";
	}

	if (health.failedJobs > 0) {
		return countLabel(health.failedJobs, "failed job");
	}

	const active = health.pendingJobs + health.runningJobs;

	if (active > 0) {
		return countLabel(active, "active job");
	}

	return "Clear";
}

export function ConnectionDetailScreen({ provider }: { provider: ConnectionProvider }) {
	const { session } = useAuth();
	const label = connectionLabel(provider);
	const connectionsQuery = useApiQuery(
		queryKeys.connections,
		useCallback((token: string) => listConnections(token), []),
	);
	const [actionError, setActionError] = useState<string | null>(null);
	const [message, setMessage] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);

	const connection = connectionsQuery.data?.find((item) => item.provider === provider) ?? null;
	const loading = connectionsQuery.loading;
	const error = actionError ?? connectionsQuery.error;

	// Connect/disconnect return the single updated connection — patch it into the
	// shared connections list so this screen, the index, and the bottom bar agree.
	const applyConnection = useCallback(
		(next: Connection) => {
			queryClient.setQueryData<Connection[]>(queryKeys.connections, (current) => {
				const list = current ?? [];

				return list.some((item) => item.provider === provider)
					? list.map((item) => (item.provider === provider ? next : item))
					: [...list, next];
			});
		},
		[provider],
	);

	async function connect() {
		if (!session) {
			return;
		}

		setSaving(true);
		setActionError(null);
		setMessage(null);

		try {
			const response = await connectProvider({
				provider,
				token: session.access_token,
			});

			applyConnection(response.connection);
			setMessage(response.message);

			if (response.connectUrl) {
				if (provider === "telegram") {
					// Telegram links via a t.me deep link — open the Telegram app
					// directly (universal link). Linking completes inside Telegram via
					// the /start handshake; a refresh then reflects the connection.
					await Linking.openURL(response.connectUrl);
				} else {
					await WebBrowser.openBrowserAsync(response.connectUrl);
				}
				await connectionsQuery.refresh();
			}
		} catch (connectError) {
			setActionError(connectError instanceof Error ? connectError.message : String(connectError));
		} finally {
			setSaving(false);
		}
	}

	async function disconnect() {
		if (!session) {
			return;
		}

		setSaving(true);
		setActionError(null);
		setMessage(null);

		try {
			const response = await disconnectProvider({
				provider,
				token: session.access_token,
			});

			applyConnection(response.connection);
		} catch (disconnectError) {
			setActionError(
				disconnectError instanceof Error ? disconnectError.message : String(disconnectError),
			);
		} finally {
			setSaving(false);
		}
	}

	const connected = connection?.status === "connected";
	const supportsConnect = connection?.supportsConnect ?? provider === "google";
	const health = connection?.health ?? null;

	return (
		<SafeAreaView edges={["bottom"]} style={styles.safe}>
			<NavHeader title={label} />
			<ScrollView contentContainerStyle={styles.content}>
				{error ? <InfoPanel body={error} title="Connection error" tone="warning" /> : null}
				{message ? <InfoPanel body={message} title="Connection update" /> : null}
				{loading ? (
					<View style={styles.loading}>
						<ActivityIndicator color={colors.inkSubtle} size="small" />
					</View>
				) : (
					<>
						<Section>
							<View style={styles.statusHeader}>
								<Pill
									tone={connected ? "good" : "default"}
									value={health?.label ?? statusLabel(connection)}
								/>
							</View>
							<RowGroup>
								<GroupRow title="Email" value={connection?.email ?? "None"} />
								<GroupRow title="Last sync" value={formatWhen(connection?.lastSyncAt)} />
								<GroupRow
									title={provider === "google" ? "Gmail" : "Status"}
									value={statusLabel(connection)}
								/>
								<GroupRow title="Brain queue" value={queueLabel(connection)} />
								<GroupRow
									title="Embeddings"
									value={
										health ? countLabel(health.embeddingBacklog, "pending document") : "Unknown"
									}
								/>
								<GroupRow
									title="Extraction"
									value={health ? countLabel(health.extractionBacklog, "pending job") : "Unknown"}
								/>
							</RowGroup>
							{health?.detail ? <Text style={styles.statusDetail}>{health.detail}</Text> : null}
						</Section>
						{health?.lastFailure ? (
							<InfoPanel body={health.lastFailure} title="Last pipeline error" tone="warning" />
						) : null}
						<Section>
							{connected ? (
								<Button disabled={saving} onPress={disconnect} variant="secondary">
									Disconnect
								</Button>
							) : (
								<Button disabled={saving || !supportsConnect} onPress={connect} variant="primary">
									Connect
								</Button>
							)}
							<Button
								disabled={saving}
								onPress={() => void connectionsQuery.refresh()}
								variant="secondary"
							>
								Refresh
							</Button>
						</Section>
						{supportsConnect ? null : (
							<InfoPanel
								body="This provider follows after the Google connector is verified."
								title="Planned connector"
							/>
						)}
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
	statusHeader: {
		alignItems: "flex-start",
	},
	statusDetail: {
		...type.small,
		color: colors.inkMuted,
	},
});
