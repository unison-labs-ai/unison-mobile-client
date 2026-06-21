import { FlashList } from "@shopify/flash-list";
import type { HomeSectionId } from "@unison/contracts";
import { useCallback } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { getHomeSection } from "../../lib/api";
import { useApiQuery } from "../../lib/query";
import { queryKeys } from "../../lib/query-keys";
import { EmptyState, InfoPanel } from "../../ui/components";
import { NavHeader } from "../../ui/nav-header";
import { colors, radii, spacing } from "../../ui/theme";
import { HomeItemRow, homeItemKey } from "./components/home-item-row";
import { useOpenHomeItem } from "./use-open-home-item";

const SECTION_LIST_LIMIT = 100;

function ListDivider() {
	return <View style={styles.divider} />;
}

// The pushed "See all" list behind a Home section — replaces the old slide-up
// panel modal so every section list is back-swipeable and deep-linkable
// (screens.md §1, §6). One screen, parameterized by section id. Virtualized with
// FlashList so a 100-item section recycles rows instead of mounting them all.
export function HomeSectionListScreen({
	emptyBody,
	sectionId,
	title,
}: {
	emptyBody: string;
	sectionId: HomeSectionId;
	title: string;
}) {
	const { error: openError, openItem, openingId } = useOpenHomeItem();
	const {
		data,
		error: loadError,
		loading,
	} = useApiQuery(
		queryKeys.homeSection(sectionId),
		useCallback(
			async (token: string) => getHomeSection({ limit: SECTION_LIST_LIMIT, sectionId, token }),
			[sectionId],
		),
	);

	const section = data?.section ?? null;
	const error = openError ?? loadError;
	const items = section?.items ?? [];

	return (
		<SafeAreaView edges={["bottom"]} style={styles.safe}>
			<NavHeader title={title} />
			<View style={styles.content}>
				{error ? <InfoPanel body={error} title="Something went wrong" tone="warning" /> : null}
				{loading && !section ? (
					<View style={styles.loading}>
						<ActivityIndicator color={colors.inkSubtle} size="small" />
					</View>
				) : items.length > 0 ? (
					<View style={styles.listCard}>
						<FlashList
							data={items}
							ItemSeparatorComponent={ListDivider}
							keyExtractor={(item) => homeItemKey(item)}
							ListFooterComponent={
								section && section.totalCount > section.items.length ? (
									<Text style={styles.truncated}>
										Showing the latest {section.items.length} of {section.totalCount}.
									</Text>
								) : null
							}
							renderItem={({ item }) => (
								<HomeItemRow
									item={item}
									onPress={(pressed) => void openItem(pressed)}
									opening={openingId === item.id}
								/>
							)}
							showsVerticalScrollIndicator={false}
						/>
					</View>
				) : (
					<EmptyState body={emptyBody} title="Nothing here yet" />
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
		paddingBottom: spacing.xl,
	},
	divider: {
		backgroundColor: colors.line,
		height: 1,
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
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
	truncated: {
		color: colors.inkSubtle,
		fontSize: 12,
		paddingVertical: spacing.sm,
		textAlign: "center",
	},
});
