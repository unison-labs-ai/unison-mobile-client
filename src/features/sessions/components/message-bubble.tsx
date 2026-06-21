import type { MessageAttachment } from "@unison/contracts";
import { Image } from "expo-image";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { colors, radii, spacing } from "../../../ui/theme";
import { type } from "../../../ui/typography";

export type MessageAuthor = "agent" | "user";

// The image grid owns the window-dimensions subscription so a text-only bubble
// (the vast majority in a thread) doesn't re-render on every rotation / keyboard /
// fold event — the hook only mounts when a bubble actually has images.
function BubbleImages({
	attachments,
	isUser,
}: {
	attachments: MessageAttachment[];
	isUser: boolean;
}) {
	const { width: windowWidth } = useWindowDimensions();
	const imageWidth = Math.min(windowWidth * (isUser ? 0.62 : 0.76), 280);

	return (
		<View style={styles.attachmentList}>
			{attachments.map((attachment) => (
				<Image
					cachePolicy="memory-disk"
					key={attachment.id}
					recyclingKey={attachment.id}
					source={attachment.displayUrl}
					style={[
						styles.attachmentImage,
						{
							aspectRatio:
								attachment.width && attachment.height ? attachment.width / attachment.height : 1,
							width: imageWidth,
						},
					]}
					transition={150}
				/>
			))}
		</View>
	);
}

// A single turn in the conversation. User turns are right-aligned pills; agent
// turns are full-width plain text for readability.
export function MessageBubble({
	attachments = [],
	author,
	text,
}: {
	attachments?: MessageAttachment[];
	author: MessageAuthor;
	text: string;
}) {
	const isUser = author === "user";
	const imageAttachments = attachments.filter(
		(attachment) => attachment.kind === "image" && attachment.displayUrl,
	);
	const hasText = text.trim().length > 0;

	return (
		<View style={[styles.row, isUser ? styles.rowUser : styles.rowAgent]}>
			<View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAgent]}>
				{imageAttachments.length > 0 ? (
					<BubbleImages attachments={imageAttachments} isUser={isUser} />
				) : null}
				{hasText ? <Text style={styles.text}>{text}</Text> : null}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	attachmentImage: {
		backgroundColor: colors.surfaceMuted,
		borderRadius: radii.md,
		maxHeight: 340,
	},
	attachmentList: {
		gap: spacing.sm,
	},
	bubble: {
		gap: spacing.sm,
		maxWidth: "100%",
	},
	bubbleAgent: {
		paddingVertical: spacing.xs,
	},
	// User turns match the web bubble: surface fill, hairline border, radius-lg.
	bubbleUser: {
		backgroundColor: colors.surface,
		borderColor: colors.border,
		borderRadius: radii.lg,
		borderWidth: 1,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	row: {
		flexDirection: "row",
	},
	rowAgent: {
		justifyContent: "flex-start",
	},
	rowUser: {
		justifyContent: "flex-end",
		maxWidth: "80%",
		alignSelf: "flex-end",
	},
	text: {
		...type.body,
		color: colors.ink,
	},
});
