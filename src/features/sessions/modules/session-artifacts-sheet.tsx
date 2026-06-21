import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "../../../ui/bottom-sheet";
import { Icon, type IconName } from "../../../ui/icons";
import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { fontFamily, type } from "../../../ui/typography";
import type { SessionArtifactEntry, SessionArtifactKind } from "./session-artifacts";

// The session artifacts sheet: one button in the chat header slides this up from
// the bottom (the shared BottomSheet shell) to show everything in this chat —
// email drafts, documents, and the recording transcript — as tappable rows. Each
// row opens that artifact's own drawer.

const KIND_ICON: Record<SessionArtifactKind, IconName> = {
	automation: "zap",
	document: "note",
	email: "mail",
	transcript: "mic",
};

const KIND_LABEL: Record<SessionArtifactKind, string> = {
	automation: "Automation",
	document: "Document",
	email: "Email draft",
	transcript: "Transcript",
};

export function SessionArtifactsSheet({
	entries,
	onClose,
	onSelect,
	visible,
}: {
	entries: SessionArtifactEntry[];
	onClose: () => void;
	onSelect: (entry: SessionArtifactEntry) => void;
	visible: boolean;
}) {
	return (
		<BottomSheet onClose={onClose} title="Artifacts" visible={visible}>
			{entries.length === 0 ? (
				<View style={styles.empty}>
					<Text style={styles.emptyTitle}>Nothing here yet</Text>
					<Text style={styles.emptyBody}>
						Email drafts, documents, and transcripts from this chat will show up here.
					</Text>
				</View>
			) : (
				<ScrollView contentContainerStyle={styles.list} style={styles.scroll}>
					{entries.map((entry) => (
						<Pressable
							accessibilityRole="button"
							key={`${entry.kind}:${entry.id}`}
							onPress={() => onSelect(entry)}
							style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}
						>
							<View style={styles.iconWrap}>
								<Icon color={colors.inkMuted} name={KIND_ICON[entry.kind]} size={18} />
							</View>
							<View style={styles.rowText}>
								<Text numberOfLines={1} style={styles.rowTitle}>
									{entry.title}
								</Text>
								<Text style={styles.rowSubtitle}>{KIND_LABEL[entry.kind]}</Text>
							</View>
							<Icon color={colors.inkSubtle} name="chevron-right" size={18} />
						</Pressable>
					))}
				</ScrollView>
			)}
		</BottomSheet>
	);
}

const styles = StyleSheet.create({
	empty: {
		alignItems: "center",
		flex: 1,
		gap: spacing.xs,
		justifyContent: "center",
		paddingHorizontal: spacing.xl,
	},
	emptyBody: {
		...type.small,
		color: colors.inkSubtle,
		textAlign: "center",
	},
	emptyTitle: {
		...type.body,
		color: colors.inkMuted,
		fontFamily: fontFamily.medium,
	},
	iconWrap: {
		alignItems: "center",
		backgroundColor: colors.surfaceMuted,
		borderRadius: radii.md,
		height: 36,
		justifyContent: "center",
		width: 36,
	},
	list: {
		gap: spacing.xs,
		paddingHorizontal: spacing.lg,
		paddingTop: spacing.xs,
	},
	row: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.md,
		paddingVertical: spacing.sm,
	},
	rowPressed: {
		opacity: opacity.pressed,
	},
	rowSubtitle: {
		...type.extrasmall,
		color: colors.inkSubtle,
	},
	rowText: {
		flex: 1,
		gap: 1,
	},
	rowTitle: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	scroll: {
		flex: 1,
	},
});
