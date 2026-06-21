import { type MenuAction, MenuView } from "@react-native-menu/menu";
import { slashCommandQuery } from "@unison/client-core";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { AttachmentMenu } from "./attachment-menu";
import type { AttachmentChoice } from "./attachment-sheet";
import { type SlashAutomation, SlashMenu } from "./composer-slash-menu";
import { IconButton } from "./icon-button";
import { Icon, type IconName } from "./icons";
import { ModelSelector } from "./model-selector";
import { colors, opacity, radii, spacing } from "./theme";
import { fontFamily } from "./typography";

type PermissionMode = "autonomous" | "human_in_the_loop" | "read_only";

type PermissionModeMeta = {
	description: string;
	icon: IconName;
	label: string;
	value: PermissionMode;
};

// `as const` keeps this a non-empty tuple so the `?? permissionModes[0]` fallback
// is always defined.
const permissionModes = [
	{
		description: "Reads connected apps and runs internal saves; external writes stay unavailable.",
		icon: "shield",
		label: "Read only",
		value: "read_only",
	},
	{
		description: "Reads, internal saves, and low-risk external saves; asks before other changes.",
		icon: "shield-check",
		label: "Human in the loop",
		value: "human_in_the_loop",
	},
	{
		description: "Runs allowed external changes automatically; asks before sends or network.",
		icon: "zap",
		label: "Autonomous",
		value: "autonomous",
	},
] as const satisfies readonly PermissionModeMeta[];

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
	automations,
	busy = false,
	dictating = false,
	model = "Auto",
	onChangeText,
	onAddAttachments,
	onMic,
	onModelPress,
	onPermissionModeChange,
	onSend,
	onStop,
	placeholder = "Ask anything",
	permissionMode,
	showModel = true,
	value,
}: {
	attachments?: Array<{ status: "compressing" | "failed" | "uploaded" | "uploading" }>;
	autoFocus?: boolean;
	automations?: SlashAutomation[];
	busy?: boolean;
	dictating?: boolean;
	model?: string;
	onAddAttachments?: (choice: AttachmentChoice) => void;
	onChangeText?: (text: string) => void;
	onMic?: () => void;
	onModelPress?: () => void;
	onPermissionModeChange?: (mode: PermissionMode) => void;
	onSend?: () => void;
	onStop?: () => void;
	placeholder?: string;
	permissionMode?: PermissionMode;
	showModel?: boolean;
	value: string;
}) {
	const hasAttachments = attachments.length > 0;
	const attachmentsReady =
		hasAttachments && attachments.every((attachment) => attachment.status === "uploaded");
	const sendDisabled = hasAttachments && !attachmentsReady;
	const hasDraft = value.trim().length > 0 || hasAttachments;
	const action = dictating ? "dictating" : hasDraft ? "send" : busy ? "stop" : "mic";
	// Slash menu: typing "/" (no whitespace yet) opens the automation command list.
	const slashQuery = onChangeText ? slashCommandQuery(value) : null;

	return (
		<View style={styles.container}>
			{slashQuery !== null ? (
				<SlashMenu
					automations={automations ?? []}
					onSelect={(token) => onChangeText?.(token)}
					query={slashQuery}
				/>
			) : null}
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
					{permissionMode && onPermissionModeChange ? (
						<PermissionModeControl mode={permissionMode} onChange={onPermissionModeChange} />
					) : null}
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

// The permission-mode picker: a pill that opens a native pull-down menu (the
// mobile analog of the web popover), listing the three modes with a checkmark on
// the active one. Mirrors AttachmentMenu / ModelSelector.
function PermissionModeControl({
	mode,
	onChange,
}: {
	mode: PermissionMode;
	onChange: (mode: PermissionMode) => void;
}) {
	const active = permissionModes.find((option) => option.value === mode) ?? permissionModes[0];
	const actions: MenuAction[] = permissionModes.map((option) => ({
		id: option.value,
		title: option.label,
		subtitle: option.description,
		state: option.value === mode ? "on" : "off",
	}));

	return (
		<MenuView
			actions={actions}
			onPressAction={({ nativeEvent }) => onChange(nativeEvent.event as PermissionMode)}
		>
			{/* Non-interactive so the tap reaches the native menu rather than this pill. */}
			<View pointerEvents="none" style={styles.modePill}>
				<Icon color={colors.inkMuted} name={active.icon} size={14} />
				<Text style={styles.modeLabel}>{active.label}</Text>
				<Icon color={colors.inkSubtle} name="chevron-down" size={14} />
			</View>
		</MenuView>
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
		flexWrap: "wrap",
		gap: spacing.xs,
		flex: 1,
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
	modeLabel: {
		color: colors.inkMuted,
		fontFamily: fontFamily.medium,
		fontSize: 12,
	},
	modePill: {
		alignItems: "center",
		backgroundColor: colors.surface,
		borderColor: colors.border,
		borderRadius: radii.pill,
		borderWidth: 1,
		flexDirection: "row",
		gap: spacing.xs,
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.xs,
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
