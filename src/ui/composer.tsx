import { Pressable, StyleSheet, TextInput, View } from "react-native";

import { AttachmentMenu } from "./attachment-menu";
import type { AttachmentChoice } from "./attachment-sheet";
import { IconButton } from "./icon-button";
import { ModelSelector } from "./model-selector";
import { colors, opacity, radii, spacing } from "./theme";
import { fontFamily } from "./typography";

// The active message composer: a growing text field with attach + model picker,
// and a single trailing action that reflects intent — dictate when empty, send
// when there's text, stop while the agent is generating.
//
// Note on the mic (`onMic`): this is *dictation* — speech transcribed into this
// text field, which the user then sends. It is deliberately NOT the Home
// "capture a thought" flow (which records straight to the brain without a chat).
export function Composer({
	attachments = [],
	autoFocus = false,
	busy = false,
	dictating = false,
	model = "Auto",
	onChangeText,
	onAddAttachments,
	onMic,
	onModelPress,
	onSend,
	onStop,
	placeholder = "Ask anything",
	showModel = true,
	value,
}: {
	attachments?: Array<{ status: "compressing" | "failed" | "uploaded" | "uploading" }>;
	autoFocus?: boolean;
	busy?: boolean;
	dictating?: boolean;
	model?: string;
	onAddAttachments?: (choice: AttachmentChoice) => void;
	onChangeText?: (text: string) => void;
	onMic?: () => void;
	onModelPress?: () => void;
	onSend?: () => void;
	onStop?: () => void;
	placeholder?: string;
	showModel?: boolean;
	value: string;
}) {
	const hasAttachments = attachments.length > 0;
	const attachmentsReady =
		hasAttachments && attachments.every((attachment) => attachment.status === "uploaded");
	const sendDisabled = hasAttachments && !attachmentsReady;
	const action =
		dictating || busy
			? dictating
				? "dictating"
				: "stop"
			: value.trim().length > 0 || hasAttachments
				? "send"
				: "mic";

	return (
		<View style={styles.container}>
			<TextInput
				autoFocus={autoFocus}
				multiline
				onChangeText={onChangeText}
				placeholder={placeholder}
				placeholderTextColor={colors.inkSubtle}
				style={styles.input}
				value={value}
			/>
			<View style={styles.controls}>
				<View style={styles.controlsLeft}>
					{onAddAttachments ? (
						<AttachmentMenu disabled={busy} onChoose={onAddAttachments}>
							<IconButton
								accessibilityLabel="Add attachment"
								background={colors.primarySoft}
								color={colors.inkMuted}
								diameter={34}
								disabled={busy}
								name="plus"
								size={19}
							/>
						</AttachmentMenu>
					) : null}
					{showModel ? <ModelSelector model={model} onPress={onModelPress} /> : null}
				</View>
				<TrailingAction
					action={action}
					onMic={onMic}
					onSend={onSend}
					onStop={onStop}
					sendDisabled={sendDisabled}
				/>
			</View>
		</View>
	);
}

function TrailingAction({
	action,
	onMic,
	onSend,
	onStop,
	sendDisabled = false,
}: {
	action: "dictating" | "mic" | "send" | "stop";
	onMic?: () => void;
	onSend?: () => void;
	onStop?: () => void;
	sendDisabled?: boolean;
}) {
	if (action === "dictating") {
		return (
			<IconButton
				accessibilityLabel="Stop dictation"
				background={colors.danger}
				color={colors.dangerForeground}
				diameter={40}
				name="mic"
				onPress={onMic}
				size={18}
			/>
		);
	}

	if (action === "stop") {
		return (
			<Pressable
				accessibilityLabel="Stop generating"
				accessibilityRole="button"
				onPress={onStop}
				style={({ pressed }) => [styles.action, styles.actionStop, pressed ? styles.pressed : null]}
			>
				<View style={styles.stopGlyph} />
			</Pressable>
		);
	}

	if (action === "send") {
		return (
			<IconButton
				accessibilityLabel="Send message"
				background={colors.primary}
				color={colors.primaryForeground}
				diameter={40}
				disabled={sendDisabled}
				name="send"
				onPress={onSend}
				size={18}
			/>
		);
	}

	return (
		<IconButton
			accessibilityLabel="Dictate message"
			background={colors.primarySoft}
			color={colors.ink}
			diameter={40}
			name="mic"
			onPress={onMic}
			size={18}
		/>
	);
}

const styles = StyleSheet.create({
	action: {
		alignItems: "center",
		borderRadius: radii.pill,
		height: 40,
		justifyContent: "center",
		width: 40,
	},
	actionStop: {
		backgroundColor: colors.primary,
	},
	// Mirrors the web composer: surface-muted fill with a hairline border and a
	// 22px super-ellipse-ish radius, so the field reads as one shared element.
	container: {
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: 22,
		borderWidth: 1,
		gap: spacing.sm,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	controls: {
		alignItems: "center",
		flexDirection: "row",
		justifyContent: "space-between",
	},
	controlsLeft: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.xs,
	},
	input: {
		color: colors.ink,
		fontFamily: fontFamily.regular,
		fontSize: 16,
		lineHeight: 22,
		maxHeight: 144,
		minHeight: 28,
		paddingTop: 2, // multiline TextInput optical fix — keeps the first line off the border
	},
	pressed: {
		opacity: opacity.pressed,
	},
	stopGlyph: {
		backgroundColor: colors.primaryForeground,
		borderRadius: 3,
		height: 12,
		width: 12,
	},
});
