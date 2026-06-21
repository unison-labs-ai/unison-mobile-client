import { useEffect, useRef, useState } from "react";
import {
	Animated,
	Modal,
	Pressable,
	ScrollView,
	StyleSheet,
	Text,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BlurOverlay } from "../../ui/blur-overlay";
import { Button, GroupRow, RowGroup } from "../../ui/components";
import { Icon } from "../../ui/icons";
import { colors, radii, spacing } from "../../ui/theme";
import { Toggle } from "../../ui/toggle";
import { fontFamily, type } from "../../ui/typography";

export type SkillEditorValues = {
	bodyMd: string;
	description: string;
	enabled: boolean;
	title: string;
};

export type SkillEditorInitial = SkillEditorValues;

// A dismissible panel that slides in from the top — the mobile form of the
// "upload a skill" modal. Title + a one-line "when to use it" + the markdown
// body. Used for both create and edit; the screen owns the save/delete calls.
export function SkillEditorSheet({
	busy = false,
	error,
	initial,
	mode,
	onClose,
	onDelete,
	onSubmit,
	visible,
}: {
	busy?: boolean;
	error?: string | null;
	initial?: SkillEditorInitial | null;
	mode: "create" | "edit";
	onClose: () => void;
	onDelete?: () => void;
	onSubmit: (values: SkillEditorValues) => void;
	visible: boolean;
}) {
	const insets = useSafeAreaInsets();
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [bodyMd, setBodyMd] = useState("");
	const [enabled, setEnabled] = useState(true);
	const slide = useRef(new Animated.Value(0)).current;

	// Re-seed the form and run the slide-in each time the sheet opens.
	useEffect(() => {
		if (!visible) {
			return;
		}

		setTitle(initial?.title ?? "");
		setDescription(initial?.description ?? "");
		setBodyMd(initial?.bodyMd ?? "");
		setEnabled(initial?.enabled ?? true);
		slide.setValue(0);
		Animated.timing(slide, {
			duration: 220,
			toValue: 1,
			useNativeDriver: true,
		}).start();
	}, [visible, initial, slide]);

	const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [-56, 0] });
	const canSave = title.trim().length > 0 && !busy;

	return (
		<Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
			<View style={styles.root}>
				<Pressable accessibilityLabel="Close" onPress={onClose} style={StyleSheet.absoluteFill}>
					<BlurOverlay />
				</Pressable>
				<Animated.View
					style={[
						styles.sheet,
						{ opacity: slide, paddingTop: insets.top + spacing.sm, transform: [{ translateY }] },
					]}
				>
					<View style={styles.header}>
						<Text style={styles.heading}>{mode === "edit" ? "Edit skill" : "New skill"}</Text>
						<Pressable accessibilityLabel="Close" hitSlop={10} onPress={onClose}>
							<Icon color={colors.inkMuted} name="close" size={22} />
						</Pressable>
					</View>
					<ScrollView
						contentContainerStyle={styles.body}
						keyboardShouldPersistTaps="handled"
						showsVerticalScrollIndicator={false}
					>
						{error ? <Text style={styles.error}>{error}</Text> : null}
						<Text style={styles.label}>Title</Text>
						<TextInput
							autoFocus
							onChangeText={setTitle}
							placeholder="e.g. Weekly review"
							placeholderTextColor={colors.inkSubtle}
							style={styles.input}
							value={title}
						/>
						<Text style={styles.label}>When to use it (optional)</Text>
						<TextInput
							multiline
							onChangeText={setDescription}
							placeholder="One line on what this is for, so the agent knows when to reach for it."
							placeholderTextColor={colors.inkSubtle}
							style={styles.input}
							value={description}
						/>
						<Text style={styles.label}>Skill</Text>
						<TextInput
							multiline
							onChangeText={setBodyMd}
							placeholder="Paste your skill here as markdown…"
							placeholderTextColor={colors.inkSubtle}
							style={[styles.input, styles.bodyInput]}
							textAlignVertical="top"
							value={bodyMd}
						/>
						{mode === "edit" ? (
							<RowGroup>
								<GroupRow
									description="When off, the assistant won't reach for this skill on its own."
									title="Enabled"
								>
									<Toggle
										accessibilityLabel="Skill enabled"
										checked={enabled}
										disabled={busy}
										onCheckedChange={setEnabled}
									/>
								</GroupRow>
							</RowGroup>
						) : null}
						<View style={styles.actions}>
							<Button
								disabled={!canSave}
								onPress={() =>
									onSubmit({
										bodyMd,
										description: description.trim(),
										enabled,
										title: title.trim(),
									})
								}
							>
								{busy ? "Saving…" : "Save skill"}
							</Button>
							{mode === "edit" && onDelete ? (
								<Button disabled={busy} onPress={onDelete} variant="danger">
									Delete skill
								</Button>
							) : null}
						</View>
					</ScrollView>
				</Animated.View>
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	actions: {
		gap: spacing.sm,
		paddingTop: spacing.sm,
	},
	body: {
		gap: spacing.xs,
		paddingBottom: spacing.xl,
		paddingHorizontal: spacing.lg,
	},
	bodyInput: {
		fontFamily: fontFamily.regular,
		minHeight: 200,
	},
	error: {
		...type.small,
		color: colors.danger,
		paddingBottom: spacing.xs,
	},
	header: {
		alignItems: "center",
		flexDirection: "row",
		justifyContent: "space-between",
		paddingBottom: spacing.sm,
		paddingHorizontal: spacing.lg,
		paddingTop: spacing.sm,
	},
	heading: {
		...type.body,
		color: colors.ink,
		fontFamily: fontFamily.medium,
		fontSize: 18,
	},
	input: {
		...type.body,
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.md,
		borderWidth: 1,
		color: colors.ink,
		marginBottom: spacing.sm,
		marginTop: spacing.xs,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	label: {
		...type.small,
		color: colors.inkMuted,
		fontFamily: fontFamily.medium,
	},
	root: {
		flex: 1,
		justifyContent: "flex-start",
	},
	sheet: {
		backgroundColor: colors.background,
		borderBottomLeftRadius: radii.lg,
		borderBottomRightRadius: radii.lg,
		borderColor: colors.border,
		borderWidth: 1,
		maxHeight: "88%",
		overflow: "hidden",
	},
});
