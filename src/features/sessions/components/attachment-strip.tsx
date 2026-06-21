import {
	ActivityIndicator,
	Image,
	Pressable,
	ScrollView,
	StyleSheet,
	Text,
	View,
} from "react-native";

import { Icon } from "../../../ui/icons";
import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { type } from "../../../ui/typography";
import type { ChatAttachmentDraft } from "../attachments";

export function AttachmentStrip({
	attachments,
	onRemove,
}: {
	attachments: ChatAttachmentDraft[];
	onRemove: (localId: string) => void;
}) {
	if (attachments.length === 0) {
		return null;
	}

	return (
		<ScrollView
			contentContainerStyle={styles.content}
			horizontal
			keyboardShouldPersistTaps="handled"
			showsHorizontalScrollIndicator={false}
		>
			{attachments.map((attachment) => (
				<View key={attachment.localId} style={styles.item}>
					<Image source={{ uri: attachment.uri }} style={styles.image} />
					{attachment.status === "compressing" || attachment.status === "uploading" ? (
						<View style={styles.overlay}>
							<ActivityIndicator color={colors.ink} size="small" />
							<Text style={styles.overlayText}>
								{attachment.status === "uploading"
									? `${Math.round(attachment.progress * 100)}%`
									: "Preparing"}
							</Text>
						</View>
					) : null}
					{attachment.status === "failed" ? (
						<View style={[styles.overlay, styles.errorOverlay]}>
							<Text numberOfLines={2} style={styles.errorText}>
								{attachment.error ?? "Upload failed"}
							</Text>
						</View>
					) : null}
					<Pressable
						accessibilityLabel="Remove attachment"
						accessibilityRole="button"
						hitSlop={8}
						onPress={() => onRemove(attachment.localId)}
						style={({ pressed }) => [styles.remove, pressed ? styles.pressed : null]}
					>
						<Icon color={colors.primaryForeground} name="close" size={14} strokeWidth={2.4} />
					</Pressable>
				</View>
			))}
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	content: {
		gap: spacing.sm,
		paddingVertical: spacing.xs,
	},
	errorOverlay: {
		backgroundColor: colors.dangerOverlay,
	},
	errorText: {
		...type.extrasmall,
		color: colors.dangerForeground,
		paddingHorizontal: spacing.xs,
		textAlign: "center",
	},
	image: {
		height: 82,
		width: 82,
	},
	item: {
		borderRadius: radii.lg,
		overflow: "hidden",
		position: "relative",
	},
	overlay: {
		alignItems: "center",
		backgroundColor: colors.overlay,
		bottom: 0,
		gap: spacing.xs,
		justifyContent: "center",
		left: 0,
		position: "absolute",
		right: 0,
		top: 0,
	},
	overlayText: {
		...type.extrasmall,
		color: colors.ink,
	},
	pressed: {
		opacity: opacity.pressed,
	},
	remove: {
		alignItems: "center",
		backgroundColor: colors.primary,
		borderRadius: radii.pill,
		height: 22,
		justifyContent: "center",
		position: "absolute",
		right: spacing.xs,
		top: spacing.xs,
		width: 22,
	},
});
