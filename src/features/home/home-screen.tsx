import type {
	AgentToolApproval,
	AgentToolApprovalDecisionRequest,
	HomeSection,
} from "@unison/contracts";
import { router } from "expo-router";
import { useCallback, useEffect } from "react";
import {
	ActivityIndicator,
	Pressable,
	RefreshControl,
	ScrollView,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { decideApproval, getHome, listApprovals } from "../../lib/api";
import { useApiQuery } from "../../lib/query";
import { queryClient, STREAM_STALE_TIME } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import { BOTTOM_BAR_CLEARANCE } from "../../ui/bottom-bar";
import { ComposerLauncher } from "../../ui/composer-launcher";
import { Icon } from "../../ui/icons";
import { PageHeader } from "../../ui/page-header";
import { colors, opacity, radii, spacing } from "../../ui/theme";
import { fontFamily, type } from "../../ui/typography";
import { useAuth } from "../auth/auth-context";
import { resolveMatchedCaptures, useRecentCaptures } from "../capture/recent-capture-store";
import { captureStatusLine } from "../sessions/capture-status";
import { IntentChip } from "../sessions/components/intent-chip";
import { SessionRow } from "../sessions/components/session-row";
import { ShimmerText } from "../sessions/components/shimmer-text";
import { useSessionsOverview } from "../sessions/use-sessions";
import { ApprovalCard } from "./components/approval-card";
import { HomeItemRow, homeItemKey } from "./components/home-item-row";
import { useOpenHomeItem } from "./use-open-home-item";

const RECENT_ACTIVITY_LIMIT = 5;
const SECTION_PREVIEW_LIMIT = 3;

function greetingForNow(now: Date = new Date()): string {
	const hour = now.getHours();

	if (hour < 5) {
		return "Good night";
	}

	if (hour < 12) {
		return "Good morning";
	}

	if (hour < 18) {
		return "Good afternoon";
	}

	return "Good evening";
}

// One surface-muted card with a quiet header and a "See all" push — the Home
// section recipe shared by every section (screens.md §1).
function SectionCard({
	children,
	onSeeAll,
	title,
}: {
	children: React.ReactNode;
	onSeeAll?: () => void;
	title: string;
}) {
	return (
		<View style={styles.sectionCard}>
			<View style={styles.sectionHeader}>
				<Text numberOfLines={1} style={styles.sectionTitle}>
					{title}
				</Text>
				{onSeeAll ? (
					<Pressable
						accessibilityRole="button"
						onPress={onSeeAll}
						style={({ pressed }) => [styles.seeAllButton, pressed ? styles.pressed : null]}
					>
						<Text style={styles.seeAllText}>See all</Text>
					</Pressable>
				) : null}
			</View>
			<View style={styles.sectionItems}>{children}</View>
		</View>
	);
}

// The placeholder live card for a capture whose session hasn't appeared yet
// (capture.md §4): the sheet collapsed into this; thread.created replaces it.
function PendingCaptureRow({ preview, queued }: { preview: string; queued: boolean }) {
	return (
		<View style={styles.pendingRow}>
			<View style={styles.pendingIcon}>
				<Icon color={colors.inkMuted} name="mic" size={16} />
			</View>
			<View style={styles.pendingText}>
				<Text numberOfLines={1} style={styles.pendingTitle}>
					{preview || "New capture"}
				</Text>
				{queued ? (
					<Text numberOfLines={1} style={styles.pendingStatus}>
						Saved on device — syncs when you’re online
					</Text>
				) : (
					<ShimmerText active numberOfLines={1} style={styles.pendingStatusLive}>
						Processing…
					</ShimmerText>
				)}
			</View>
		</View>
	);
}

export function HomeScreen() {
	const { bootstrap, session } = useAuth();
	const firstName = bootstrap?.profile.displayName?.trim().split(/\s+/)[0] ?? null;

	const overview = useSessionsOverview();
	const recentCaptures = useRecentCaptures();
	const { error: openError, openItem, openingId } = useOpenHomeItem();

	const loadHome = useCallback(async (token: string) => getHome(token), []);
	const {
		data: homeData,
		error: loadError,
		loading,
	} = useApiQuery(queryKeys.home, loadHome, { staleTime: STREAM_STALE_TIME });

	const approvals = useApiQuery(
		queryKeys.approvalsPending,
		useCallback(async (token: string) => listApprovals({ status: "pending", token }), []),
		{ staleTime: STREAM_STALE_TIME },
	);

	// Once a capture's session row exists, its placeholder card retires.
	useEffect(() => {
		const matched = new Set<string>();

		for (const item of overview.sessions) {
			if (item.captureId) {
				matched.add(item.captureId);
			}
		}

		resolveMatchedCaptures(matched);
	}, [overview.sessions]);

	const sections = new Map<string, HomeSection>();

	for (const section of homeData?.sections ?? []) {
		sections.set(section.id, section);
	}

	const review = sections.get("ready_for_review") ?? null;
	const reminders = sections.get("reminders") ?? null;
	const notifications = sections.get("notifications") ?? null;
	const pendingApprovals = approvals.data ?? [];
	const recentSessions = overview.sessions.slice(0, RECENT_ACTIVITY_LIMIT);
	const unmatchedCaptures = recentCaptures.filter(
		(capture) =>
			!capture.captureId || !overview.sessions.some((item) => item.captureId === capture.captureId),
	);
	const needsAttention = pendingApprovals.length > 0 || (review?.items.length ?? 0) > 0;
	const hasActivity = recentSessions.length > 0 || unmatchedCaptures.length > 0;
	const isEmpty =
		!loading &&
		!needsAttention &&
		!hasActivity &&
		(reminders?.items.length ?? 0) === 0 &&
		(notifications?.items.length ?? 0) === 0;
	const error = openError ?? loadError ?? approvals.error;

	const decide = async (approvalId: string, request: AgentToolApprovalDecisionRequest) => {
		if (!session) {
			return;
		}

		// Optimistically drop the decided approval so the card disappears in the
		// same frame instead of after a refetch round-trip; roll back on failure.
		const previous = queryClient.getQueryData<AgentToolApproval[]>(queryKeys.approvalsPending);
		queryClient.setQueryData<AgentToolApproval[]>(queryKeys.approvalsPending, (current) =>
			(current ?? []).filter((approval) => approval.id !== approvalId),
		);

		try {
			await decideApproval({
				approvalId,
				request,
				token: session.access_token,
			});
			void queryClient.invalidateQueries({ queryKey: queryKeys.home });
		} catch (caught) {
			if (previous) {
				queryClient.setQueryData(queryKeys.approvalsPending, previous);
			}
			void queryClient.invalidateQueries({ queryKey: queryKeys.approvalsPending });
			throw caught;
		}
	};

	return (
		<SafeAreaView edges={[]} style={styles.safe}>
			<PageHeader title="Home" />
			<ScrollView
				contentContainerStyle={styles.content}
				refreshControl={
					<RefreshControl
						onRefresh={() => {
							void queryClient.invalidateQueries({ queryKey: queryKeys.home });
							void overview.refresh();
						}}
						refreshing={false}
						tintColor={colors.inkSubtle}
					/>
				}
				showsVerticalScrollIndicator={false}
			>
				<View style={styles.hero}>
					<Text style={styles.greeting}>
						{greetingForNow()}
						{firstName ? `, ${firstName}` : ""}
					</Text>
					<ComposerLauncher onPress={() => router.push("/sessions/new")} />
				</View>

				{error ? <Text style={styles.error}>{error}</Text> : null}
				{loading && !homeData ? (
					<View style={styles.loadingRow}>
						<ActivityIndicator color={colors.inkSubtle} size="small" />
					</View>
				) : null}

				{needsAttention ? (
					<SectionCard
						onSeeAll={review ? () => router.push("/review") : undefined}
						title="Needs attention"
					>
						{pendingApprovals.map((approval) => (
							<ApprovalCard
								approval={approval}
								key={approval.id}
								onDecide={(decision) => decide(approval.id, decision)}
								onOpenSession={() => router.push(`/sessions/${approval.sessionId}`)}
							/>
						))}
						{(review?.items ?? []).slice(0, SECTION_PREVIEW_LIMIT).map((item) => (
							<HomeItemRow
								item={item}
								key={homeItemKey(item)}
								onPress={(pressed) => void openItem(pressed)}
								opening={openingId === item.id}
							/>
						))}
					</SectionCard>
				) : null}

				{hasActivity ? (
					<SectionCard onSeeAll={() => router.push("/activity")} title="Activity">
						{unmatchedCaptures.map((capture) => (
							<PendingCaptureRow
								key={capture.clientCaptureId}
								preview={capture.preview}
								queued={capture.status === "queued"}
							/>
						))}
						{recentSessions.map((item) => {
							const capture = overview.captureBySessionId.get(item.id) ?? null;
							const intent = overview.intentBySessionId.get(item.id);
							const needsReview = overview.needsReview.has(item.id);
							const status = captureStatusLine({
								capture,
								live: overview.live.has(item.id),
								needsReview,
							});

							return (
								<SessionRow
									chip={
										<>
											{intent ? <IntentChip intent={intent} /> : null}
											{needsReview ? <Text style={styles.needsReview}>Needs review</Text> : null}
										</>
									}
									key={item.id}
									live={status?.live ?? overview.live.has(item.id)}
									onPress={() => router.push(`/sessions/${item.id}`)}
									session={item}
									statusLine={status?.line ?? null}
								/>
							);
						})}
					</SectionCard>
				) : null}

				{reminders && reminders.items.length > 0 ? (
					<SectionCard onSeeAll={() => router.push("/reminders")} title={reminders.title}>
						{reminders.items.slice(0, SECTION_PREVIEW_LIMIT).map((item) => (
							<HomeItemRow
								item={item}
								key={homeItemKey(item)}
								onPress={(pressed) => void openItem(pressed)}
								opening={openingId === item.id}
							/>
						))}
					</SectionCard>
				) : null}

				{notifications && notifications.items.length > 0 ? (
					<SectionCard onSeeAll={() => router.push("/notifications")} title={notifications.title}>
						{notifications.items.slice(0, SECTION_PREVIEW_LIMIT).map((item) => (
							<HomeItemRow
								item={item}
								key={homeItemKey(item)}
								onPress={(pressed) => void openItem(pressed)}
								opening={openingId === item.id}
							/>
						))}
					</SectionCard>
				) : null}

				{isEmpty ? (
					<View style={styles.emptyHint}>
						<Icon color={colors.inkSubtle} name="mic" size={16} />
						<Text style={styles.emptyHintText}>
							Tap the mic to capture your first thought — or type above.
						</Text>
					</View>
				) : null}
			</ScrollView>
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	content: {
		gap: spacing.md,
		padding: spacing.lg,
		paddingBottom: BOTTOM_BAR_CLEARANCE,
		paddingTop: spacing.sm,
	},
	emptyHint: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.sm,
		justifyContent: "center",
		paddingVertical: spacing.xl,
	},
	emptyHintText: {
		...type.small,
		color: colors.inkSubtle,
		flexShrink: 1,
	},
	error: {
		...type.small,
		color: colors.danger,
	},
	greeting: {
		...type.h4,
		color: colors.ink,
	},
	hero: {
		gap: spacing.md,
		paddingBottom: spacing.sm,
		paddingTop: spacing.sm,
	},
	loadingRow: {
		alignItems: "center",
		paddingVertical: spacing.xs,
	},
	needsReview: {
		...type.extrasmall,
		color: colors.warning,
	},
	pendingIcon: {
		alignItems: "center",
		backgroundColor: colors.surface,
		borderRadius: radii.pill,
		height: 34,
		justifyContent: "center",
		width: 34,
	},
	pendingRow: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.md,
		minHeight: 56,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	pendingStatus: {
		...type.small,
		color: colors.inkSubtle,
	},
	pendingStatusLive: {
		...type.small,
		color: colors.inkMuted,
	},
	pendingText: {
		flex: 1,
		gap: 2,
		minWidth: 0,
	},
	pendingTitle: {
		...type.body,
		color: colors.ink,
	},
	pressed: {
		opacity: opacity.pressed,
	},
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
	sectionCard: {
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.lg,
		borderWidth: 1,
		overflow: "hidden",
		paddingBottom: spacing.xs,
		paddingTop: spacing.md,
	},
	sectionHeader: {
		alignItems: "center",
		flexDirection: "row",
		justifyContent: "space-between",
		paddingBottom: spacing.xs,
		paddingHorizontal: spacing.md,
	},
	sectionItems: {
		paddingTop: spacing.xs,
	},
	sectionTitle: {
		...type.small,
		color: colors.ink,
		flex: 1,
		fontFamily: fontFamily.medium,
	},
	seeAllButton: {
		alignItems: "center",
		borderRadius: radii.md,
		justifyContent: "center",
		minHeight: 32,
		paddingHorizontal: spacing.sm,
	},
	seeAllText: {
		...type.extrasmall,
		color: colors.inkSubtle,
	},
});
