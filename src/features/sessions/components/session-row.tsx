import type { Session } from "@unison/contracts";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "../../../ui/icons";
import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { type } from "../../../ui/typography";
import { displayTitle, formatWhen } from "../../home/feed-format";
import { ORIGIN_META, sessionOriginKey } from "../origin";
import { useSessionTitlePending } from "../session-title";
import { ShimmerText } from "./shimmer-text";
import { TitleSkeleton } from "./title-skeleton";

// One session row — the same component on Home's Recent activity and the
// Activity list, so the two surfaces are views over one thing (web parity:
// screens.md §2). The status line carries liveness: a shimmering one-liner
// while the session is mid-turn, the origin label + chips otherwise.
export function SessionRow({
	chip,
	live,
	onPress,
	session,
	statusLine,
}: {
	// Small trailing element after the status line (e.g. the capture type chip).
	chip?: React.ReactNode;
	live: boolean;
	onPress(): void;
	session: Session;
	statusLine?: string | null;
}) {
	const origin = ORIGIN_META[sessionOriginKey(session)];
	const title = session.title ? displayTitle(session.title) : "Untitled session";
	const titlePending = useSessionTitlePending(session);
	const when = session.lastMessageAt ?? session.createdAt;
	const status = statusLine ?? (live ? "Working…" : origin.label);

	return (
		<Pressable
			accessibilityRole="button"
			onPress={onPress}
			style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}
		>
			<View style={styles.iconWrap}>
				<Icon color={colors.inkMuted} name={origin.icon} size={16} />
			</View>
			<View style={styles.text}>
				{titlePending ? (
					<TitleSkeleton height={12} style={styles.titleSkeleton} width={156} />
				) : (
					<Text numberOfLines={1} style={styles.title}>
						{title}
					</Text>
				)}
				<View style={styles.statusRow}>
					{live ? (
						<ShimmerText active numberOfLines={1} style={styles.statusLive}>
							{status}
						</ShimmerText>
					) : (
						<Text numberOfLines={1} style={styles.status}>
							{status}
						</Text>
					)}
					{chip}
				</View>
			</View>
			<Text style={styles.time}>{formatWhen(when)}</Text>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	iconWrap: {
		alignItems: "center",
		backgroundColor: colors.surface,
		borderRadius: radii.pill,
		height: 34,
		justifyContent: "center",
		width: 34,
	},
	row: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.md,
		minHeight: 56,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	rowPressed: {
		backgroundColor: colors.primarySoft,
	},
	status: {
		...type.small,
		color: colors.inkSubtle,
		flexShrink: 1,
	},
	statusLive: {
		...type.small,
		color: colors.inkMuted,
		flexShrink: 1,
	},
	statusRow: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.xs,
	},
	text: {
		flex: 1,
		gap: 2,
		minWidth: 0,
	},
	time: {
		...type.extrasmall,
		color: colors.inkSubtle,
		flexShrink: 0,
	},
	title: {
		...type.body,
		color: colors.ink,
	},
	// The text column is gap-2; the bar needs a nudge to sit on the title line.
	titleSkeleton: {
		marginVertical: 4,
	},
	pressed: {
		opacity: opacity.pressed,
	},
});
