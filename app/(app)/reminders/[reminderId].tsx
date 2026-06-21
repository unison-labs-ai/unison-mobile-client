import type { Reminder } from "@unison/contracts";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../../../src/features/auth/auth-context";
import { completeReminder, getReminder, snoozeReminder } from "../../../src/lib/api";
import { Button, EmptyState } from "../../../src/ui/components";
import { NavHeader } from "../../../src/ui/nav-header";
import { colors, radii, spacing } from "../../../src/ui/theme";
import { fontFamily, type } from "../../../src/ui/typography";

type ActionName = "complete" | "snooze";

function formatReminderTime(value: string): string {
	const date = new Date(value);

	if (Number.isNaN(date.getTime())) {
		return value;
	}

	return date.toLocaleString(undefined, {
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		month: "short",
		year: "numeric",
	});
}

export default function ReminderDetailScreen() {
	const { reminderId } = useLocalSearchParams<{ reminderId: string }>();
	const { session } = useAuth();
	const [action, setAction] = useState<ActionName | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [reminder, setReminder] = useState<Reminder | null>(null);

	useEffect(() => {
		let cancelled = false;

		async function load() {
			if (!session || !reminderId) {
				setLoading(false);
				return;
			}

			setError(null);
			setLoading(true);

			try {
				const next = await getReminder(session.access_token, reminderId);

				if (!cancelled) {
					setReminder(next);
				}
			} catch (loadError) {
				if (!cancelled) {
					setError(loadError instanceof Error ? loadError.message : String(loadError));
				}
			} finally {
				if (!cancelled) {
					setLoading(false);
				}
			}
		}

		void load();

		return () => {
			cancelled = true;
		};
	}, [reminderId, session]);

	async function complete() {
		if (!session || !reminderId) {
			return;
		}

		setAction("complete");
		setError(null);

		try {
			setReminder(await completeReminder({ reminderId, token: session.access_token }));
		} catch (completeError) {
			setError(completeError instanceof Error ? completeError.message : String(completeError));
		} finally {
			setAction(null);
		}
	}

	async function snooze() {
		if (!session || !reminderId) {
			return;
		}

		setAction("snooze");
		setError(null);

		try {
			setReminder(
				await snoozeReminder({
					reminderId,
					request: {
						snoozedUntil: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
					},
					token: session.access_token,
				}),
			);
		} catch (snoozeError) {
			setError(snoozeError instanceof Error ? snoozeError.message : String(snoozeError));
		} finally {
			setAction(null);
		}
	}

	const disabled = action !== null || reminder?.status === "sent";

	return (
		<SafeAreaView edges={["bottom"]} style={styles.safe}>
			<NavHeader title={reminder?.title ?? "Reminder"} />
			{loading ? (
				<View style={styles.loading}>
					<ActivityIndicator color={colors.inkSubtle} size="small" />
				</View>
			) : reminder ? (
				<ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
					<View style={styles.header}>
						<Text style={styles.meta}>{formatReminderTime(reminder.dueAt)}</Text>
						<Text style={styles.status}>{reminder.status}</Text>
					</View>
					{error ? <Text style={styles.error}>{error}</Text> : null}
					{reminder.body ? (
						<View style={styles.panel}>
							<Text style={styles.panelTitle}>Body</Text>
							<Text style={styles.panelText}>{reminder.body}</Text>
						</View>
					) : null}
					<View style={styles.panel}>
						<Text style={styles.panelTitle}>Source</Text>
						<Text style={styles.panelText}>{String(reminder.metadata.source ?? "manual")}</Text>
					</View>
					<View style={styles.actions}>
						<Button disabled={disabled} onPress={complete}>
							{action === "complete" ? "Completing..." : "Mark complete"}
						</Button>
						<Button disabled={disabled} onPress={snooze} variant="secondary">
							{action === "snooze" ? "Snoozing..." : "Snooze 1 hour"}
						</Button>
					</View>
				</ScrollView>
			) : (
				<View style={styles.emptyWrap}>
					<EmptyState
						body={error ?? "This reminder could not be loaded."}
						title="Reminder not found"
					/>
				</View>
			)}
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	actions: {
		gap: spacing.sm,
	},
	content: {
		gap: spacing.lg,
		padding: spacing.lg,
		paddingBottom: spacing.xl,
	},
	emptyWrap: {
		padding: spacing.lg,
	},
	error: {
		...type.small,
		color: colors.danger,
	},
	header: {
		gap: spacing.sm,
	},
	loading: {
		alignItems: "center",
		flex: 1,
		justifyContent: "center",
	},
	meta: {
		...type.small,
		color: colors.inkMuted,
	},
	panel: {
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.lg,
		borderWidth: 1,
		gap: spacing.sm,
		padding: spacing.md,
	},
	panelText: {
		...type.small,
		color: colors.inkMuted,
	},
	panelTitle: {
		...type.body,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
	status: {
		...type.extrasmall,
		alignSelf: "flex-start",
		color: colors.inkSubtle,
		textTransform: "uppercase",
	},
});
