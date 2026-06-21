import type { HomeFeedItem } from "@unison/contracts";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { Icon, type IconName } from "../../../ui/icons";
import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { type } from "../../../ui/typography";
import { displayTitle, formatWhen } from "../feed-format";

function iconName(value: string): IconName {
	if (
		value === "bell" ||
		value === "clock" ||
		value === "file-clock" ||
		value === "git-pull-request" ||
		value === "list-todo" ||
		value === "mail" ||
		value === "message-square" ||
		value === "sparkle"
	) {
		return value;
	}

	return "bell";
}

export function homeItemKey(item: HomeFeedItem): string {
	return `${item.kind}:${item.id}`;
}

// One feed item, laid out like a mail row: a single-line title with a compact
// timestamp sharing the line, a two-line body, then one quiet source line. The
// title owns the width — nothing else competes with it. Shared by the Home
// sections and the pushed section list screens.
export function HomeItemRow({
	item,
	onPress,
	opening,
}: {
	item: HomeFeedItem;
	onPress(item: HomeFeedItem): void;
	opening: boolean;
}) {
	const meta = [item.sourceLabel, item.urgency].filter(Boolean).join(" · ");

	return (
		<Pressable
			accessibilityRole="button"
			disabled={opening}
			onPress={() => onPress(item)}
			style={({ pressed }) => [
				styles.itemRow,
				pressed && !opening ? styles.itemRowPressed : null,
				opening ? styles.opening : null,
			]}
		>
			<View style={styles.itemIcon}>
				<Icon color={colors.inkMuted} name={iconName(item.icon)} size={18} />
			</View>
			<View style={styles.itemText}>
				<View style={styles.itemTopRow}>
					{item.unread ? <View style={styles.unreadDot} /> : null}
					<Text numberOfLines={1} style={styles.itemTitle}>
						{displayTitle(item.title)}
					</Text>
					{opening ? (
						<ActivityIndicator color={colors.inkSubtle} size="small" />
					) : (
						<Text style={styles.itemTime}>{formatWhen(item.occurredAt)}</Text>
					)}
				</View>
				{item.body ? (
					<Text numberOfLines={2} style={styles.itemBody}>
						{item.body}
					</Text>
				) : null}
				{meta ? (
					<Text numberOfLines={1} style={styles.itemMeta}>
						{meta}
					</Text>
				) : null}
			</View>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	itemBody: {
		...type.small,
		color: colors.inkMuted,
	},
	itemIcon: {
		alignItems: "center",
		backgroundColor: colors.surface,
		borderRadius: radii.pill,
		height: 36,
		justifyContent: "center",
		width: 36,
	},
	itemMeta: {
		...type.extrasmall,
		color: colors.inkSubtle,
		textTransform: "uppercase",
	},
	itemRow: {
		alignItems: "flex-start",
		flexDirection: "row",
		gap: spacing.md,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	itemRowPressed: {
		backgroundColor: colors.primarySoft,
	},
	itemText: {
		flex: 1,
		gap: 2,
		minWidth: 0,
	},
	itemTime: {
		...type.extrasmall,
		color: colors.inkSubtle,
		flexShrink: 0,
	},
	itemTitle: {
		...type.body,
		color: colors.ink,
		flex: 1,
	},
	itemTopRow: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.sm,
	},
	opening: {
		opacity: opacity.disabled,
	},
	unreadDot: {
		backgroundColor: colors.skyForeground,
		borderRadius: radii.pill,
		flexShrink: 0,
		height: 8,
		width: 8,
	},
});
