import type { SkillListItem, SkillRecord } from "@unison/contracts";
import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { createSkill, deleteSkill, getSkill, listSkills, updateSkill } from "../../lib/api";
import { useApiQuery } from "../../lib/query";
import { queryClient } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import { Button, EmptyState, InfoPanel, RowButton, RowGroup, Section } from "../../ui/components";
import { NavHeader } from "../../ui/nav-header";
import { colors, spacing } from "../../ui/theme";
import { useAuth } from "../auth/auth-context";
import { SkillEditorSheet, type SkillEditorValues } from "./skill-editor-sheet";

type EditorState = { mode: "create" } | { mode: "edit"; skill: SkillRecord };

// Settings → Skills: the user's uploaded markdown skills. Tap a skill to edit
// (loads its full body); the editor slides in from the top. New skills are
// created through the same sheet.
export function SkillsSettingsScreen() {
	const { session } = useAuth();
	const skills = useApiQuery(
		queryKeys.skills,
		useCallback((token: string) => listSkills(token), []),
	);
	const [editor, setEditor] = useState<EditorState | null>(null);
	const [busy, setBusy] = useState(false);
	const [editorError, setEditorError] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);

	const items = skills.data ?? [];

	function closeEditor() {
		setEditor(null);
		setEditorError(null);
	}

	function openCreate() {
		setActionError(null);
		setEditorError(null);
		setEditor({ mode: "create" });
	}

	async function openEdit(item: SkillListItem) {
		if (!session) {
			return;
		}

		setActionError(null);

		try {
			const full = await getSkill({ skillId: item.id, token: session.access_token });

			setEditorError(null);
			setEditor({ mode: "edit", skill: full });
		} catch (error) {
			setActionError(error instanceof Error ? error.message : String(error));
		}
	}

	async function submitEditor(values: SkillEditorValues) {
		if (!session || !editor) {
			return;
		}

		setBusy(true);
		setEditorError(null);

		try {
			if (editor.mode === "create") {
				await createSkill({
					request: {
						bodyMd: values.bodyMd,
						description: values.description,
						title: values.title,
					},
					token: session.access_token,
				});
			} else {
				await updateSkill({
					request: {
						baseVersion: editor.skill.version,
						bodyMd: values.bodyMd,
						description: values.description,
						enabled: values.enabled,
						title: values.title,
					},
					skillId: editor.skill.id,
					token: session.access_token,
				});
			}

			await queryClient.invalidateQueries({ queryKey: queryKeys.skills });
			closeEditor();
		} catch (error) {
			setEditorError(error instanceof Error ? error.message : String(error));
		} finally {
			setBusy(false);
		}
	}

	function confirmDelete() {
		if (editor?.mode !== "edit") {
			return;
		}

		const target = editor.skill;

		Alert.alert("Delete skill", `Delete “${target.title}”? This can't be undone.`, [
			{ style: "cancel", text: "Cancel" },
			{ onPress: () => void removeSkill(target.id), style: "destructive", text: "Delete" },
		]);
	}

	async function removeSkill(skillId: string) {
		if (!session) {
			return;
		}

		setBusy(true);
		setEditorError(null);

		try {
			await deleteSkill({ skillId, token: session.access_token });
			await queryClient.invalidateQueries({ queryKey: queryKeys.skills });
			closeEditor();
		} catch (error) {
			setEditorError(error instanceof Error ? error.message : String(error));
		} finally {
			setBusy(false);
		}
	}

	return (
		<SafeAreaView edges={["bottom"]} style={styles.safe}>
			<NavHeader title="Skills" />
			<ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
				<InfoPanel
					body="Skills are reusable instructions you write once — a playbook, a house style, a checklist. Your assistant loads the right one when a task matches, or when you ask for it by name."
					title="What are skills?"
				/>
				{actionError ? (
					<InfoPanel body={actionError} title="Something went wrong" tone="warning" />
				) : null}
				{skills.error ? (
					<InfoPanel body={skills.error} title="Couldn’t load skills" tone="warning" />
				) : null}
				<Button onPress={openCreate}>New skill</Button>
				{skills.loading && items.length === 0 ? (
					<View style={styles.loading}>
						<ActivityIndicator color={colors.inkSubtle} size="small" />
					</View>
				) : items.length === 0 ? (
					<EmptyState
						body="Upload your first skill and your assistant can start using it."
						title="No skills yet"
					/>
				) : (
					<Section title="Your skills">
						<RowGroup>
							{items.map((item) => (
								<RowButton
									key={item.id}
									meta={item.enabled ? undefined : "Off"}
									onPress={() => void openEdit(item)}
									subtitle={item.description || "No description"}
									title={item.title}
								/>
							))}
						</RowGroup>
					</Section>
				)}
			</ScrollView>
			<SkillEditorSheet
				busy={busy}
				error={editorError}
				initial={
					editor?.mode === "edit"
						? {
								bodyMd: editor.skill.bodyMd,
								description: editor.skill.description,
								enabled: editor.skill.enabled,
								title: editor.skill.title,
							}
						: null
				}
				mode={editor?.mode ?? "create"}
				onClose={closeEditor}
				onDelete={confirmDelete}
				onSubmit={submitEditor}
				visible={editor !== null}
			/>
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	content: {
		gap: spacing.lg,
		padding: spacing.lg,
		paddingBottom: spacing.xl,
	},
	loading: {
		alignItems: "center",
		paddingVertical: spacing.xl,
	},
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
});
