import { FlashList } from "@shopify/flash-list";
import type { CaptureIntent, Session } from "@unison/contracts";
import { router, useLocalSearchParams } from "expo-router";
import { memo, useCallback } from "react";
import {
	ActivityIndicator,
	RefreshControl,
	ScrollView,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BOTTOM_BAR_CLEARANCE } from "../../ui/bottom-bar";
import { Chip } from "../../ui/chip";
import { EmptyState, InfoPanel } from "../../ui/components";
import { IconButton } from "../../ui/icon-button";
import { PageHeader } from "../../ui/page-header";
import { colors, radii, spacing } from "../../ui/theme";
import { type } from "../../ui/typography";
import { IntentChip } from "./components/intent-chip";
import { SessionRow } from "./components/session-row";
import { type OriginKey, sessionOriginKey } from "./origin";
import { useSessionsOverview } from "./use-sessions";

// Filter chips are sugar over `?origin=` (navigation.md §3 URL discipline).
const FILTERS: { key: OriginKey | "all"; label: string }[] = [
	{ key: "all", label: "All" },
	{ key: "chat", label: "Chats" },
	{ key: "capture", label: "Recordings" },
	{ key: "automation", label: "Automations" },
	{ key: "connector", label: "Connectors" },
	{ key: "system", label: "System" },
];

const EMPTY_COPY: Record<OriginKey | "all", { body: string; title: string }> = {
	all: {
		body: "Everything that happens — chats, recordings, automation runs — shows up here.",
		title: "No activity yet",
	},
	automation: {
		body: "When an automation fires, its run shows up here as a session.",
		title: "No automation runs yet",
	},
	capture: {
		body: "Tap the mic to make one. Recordings land here as sessions.",
		title: "No recordings yet",
	},
	chat: { body: "Ask anything from Home to start one.", title: "No chats yet" },
	connector: {
		body: "Sessions started by connected sources will show up here.",
		title: "No connector sessions yet",
	},
	system: { body: "System sessions will show up here.", title: "No system sessions yet" },
};

function ListDivider() {
	return <View style={styles.divider} />;
}

// One Activity row, memoised on primitive props + a stable `onOpen` so a recycled
// FlashList row skips re-render when its data is unchanged (the chip JSX is built
// here, only when the row actually renders, instead of by the parent every pass).
const ActivitySessionRow = memo(function ActivitySessionRow({
	intent,
	live,
	needsReview,
	onOpen,
	session,
}: {
	intent: CaptureIntent | undefined;
	live: boolean;
	needsReview: boolean;
	onOpen: (sessionId: string) => void;
	session: Session;
}) {
	return (
		<SessionRow
			chip={
				<>
					{intent ? <IntentChip intent={intent} /> : null}
					{needsReview ? <Text style={styles.needsReview}>Needs review</Text> : null}
				</>
			}
			live={live}
			onPress={() => onOpen(session.id)}
			session={session}
		/>
	);
});

// The unified session list — the product thesis as a screen (screens.md §2).
// One list over every origin; recordings are a filter, not a place. Virtualized
// with FlashList so the (unbounded) session set recycles rows instead of mounting
// every session at once.
export function ActivityScreen() {
	const params = useLocalSearchParams<{ origin?: string }>();
	const overview = useSessionsOverview();

	const activeFilter: OriginKey | "all" = FILTERS.some((filter) => filter.key === params.origin)
		? (params.origin as OriginKey)
		: "all";
	const sessions =
		activeFilter === "all"
			? overview.sessions
			: overview.sessions.filter((session) => sessionOriginKey(session) === activeFilter);

	const setFilter = (key: OriginKey | "all") => {
		router.setParams({ origin: key === "all" ? undefined : key });
	};

	const openSession = useCallback((sessionId: string) => {
		router.push(`/sessions/${sessionId}`);
	}, []);

	return (
		<SafeAreaView edges={[]} style={styles.safe}>
			<PageHeader
				right={
					<IconButton
						accessibilityLabel="New session"
						background={colors.surface}
						diameter={36}
						name="plus"
						onPress={() => router.push("/sessions/new")}
					/>
				}
				title="Activity"
			/>
			<ScrollView
				contentContainerStyle={styles.filters}
				horizontal
				showsHorizontalScrollIndicator={false}
				style={styles.filtersBar}
			>
				{FILTERS.map((filter) => (
					<Chip
						key={filter.key}
						label={filter.label}
						onPress={() => setFilter(filter.key)}
						selected={activeFilter === filter.key}
					/>
				))}
			</ScrollView>
			<View style={styles.content}>
				{overview.error ? (
					<InfoPanel body={overview.error} title="Couldn’t load activity" tone="warning" />
				) : null}
				{overview.loading ? (
					<View style={styles.loading}>
						<ActivityIndicator color={colors.inkSubtle} size="small" />
					</View>
				) : sessions.length > 0 ? (
					<View style={styles.listCard}>
						<FlashList
							data={sessions}
							ItemSeparatorComponent={ListDivider}
							keyExtractor={(session) => session.id}
							refreshControl={
								<RefreshControl
									onRefresh={() => void overview.refresh()}
									refreshing={false}
									tintColor={colors.inkSubtle}
								/>
							}
							renderItem={({ item }) => (
								<ActivitySessionRow
									intent={overview.intentBySessionId.get(item.id)}
									live={overview.live.has(item.id)}
									needsReview={overview.needsReview.has(item.id)}
									onOpen={openSession}
									session={item}
								/>
							)}
							showsVerticalScrollIndicator={false}
						/>
					</View>
				) : (
					<EmptyState body={EMPTY_COPY[activeFilter].body} title={EMPTY_COPY[activeFilter].title} />
				)}
			</View>
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	content: {
		flex: 1,
		gap: spacing.md,
		padding: spacing.lg,
		paddingBottom: BOTTOM_BAR_CLEARANCE,
		paddingTop: spacing.sm,
	},
	divider: {
		backgroundColor: colors.line,
		height: 1,
	},
	filters: {
		alignItems: "center",
		gap: spacing.xs,
		paddingHorizontal: spacing.lg,
	},
	// Fixed height so chips never get vertically clipped by the scroll view.
	filtersBar: {
		flexGrow: 0,
		height: 48,
	},
	listCard: {
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.lg,
		borderWidth: 1,
		flex: 1,
		overflow: "hidden",
	},
	loading: {
		alignItems: "center",
		paddingVertical: spacing.xl,
	},
	needsReview: {
		...type.extrasmall,
		color: colors.warning,
	},
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
});
