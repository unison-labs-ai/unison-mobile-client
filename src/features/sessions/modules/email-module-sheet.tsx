import type { SessionArtifact } from "@unison/contracts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	Alert,
	Linking,
	Pressable,
	StyleSheet,
	Text,
	TextInput,
	View,
} from "react-native";

import { getArtifact, MobileApiError, sendArtifactEmail, updateArtifact } from "../../../lib/api";
import { BottomSheet } from "../../../ui/bottom-sheet";
import { Icon, type IconName } from "../../../ui/icons";
import { colors, radii, spacing } from "../../../ui/theme";
import { fontFamily, type } from "../../../ui/typography";
import { useAuth } from "../../auth/auth-context";
import {
	type EmailFields,
	fieldsFromArtifact,
	gmailComposeUrl,
	isSent,
	serializeFields,
	splitList,
} from "./email-artifact";
import { EmailBodyEditor, type EmailBodyEditorHandle } from "./email-body-editor";
import { RecipientsSection } from "./recipients-field";

// The mobile email module: a drawer that slides up from the bottom over the
// chat, rendering the same editable draft as the web module (subject +
// recipients + a rich TipTap body) with debounced autosave to the artifact
// payload (PATCH /v1/artifacts/:id, 409-reconciled) and a user-initiated Send.
// Opened by tapping the email artifact chip in the transcript.

const AUTOSAVE_DEBOUNCE_MS = 800;

export function EmailModuleSheet({
	artifactId,
	onClose,
	visible,
}: {
	artifactId: string | null;
	onClose: () => void;
	visible: boolean;
}) {
	const { session } = useAuth();
	const token = session?.access_token ?? null;

	const [artifact, setArtifact] = useState<SessionArtifact | null>(null);
	const [status, setStatus] = useState<"error" | "idle" | "loading">("idle");

	useEffect(() => {
		if (!visible || !artifactId || !token) {
			return;
		}

		let cancelled = false;
		setStatus("loading");
		setArtifact(null);

		getArtifact(token, artifactId)
			.then((response) => {
				if (!cancelled) {
					setArtifact(response.artifact);
					setStatus("idle");
				}
			})
			.catch(() => {
				if (!cancelled) {
					setStatus("error");
				}
			});

		return () => {
			cancelled = true;
		};
	}, [visible, artifactId, token]);

	return (
		<BottomSheet onClose={onClose} visible={visible}>
			{status === "loading" ? (
				<View style={styles.fill}>
					<ActivityIndicator color={colors.inkSubtle} />
				</View>
			) : status === "error" || !artifact ? (
				<View style={styles.fill}>
					<Text style={styles.errorText}>Couldn't load this draft.</Text>
				</View>
			) : isSent(artifact) ? (
				<SentBody artifact={artifact} />
			) : token ? (
				<EmailDraftEditor artifact={artifact} key={artifact.id} onClose={onClose} token={token} />
			) : null}
		</BottomSheet>
	);
}

type EditableFields = Omit<EmailFields, "body">;

function EmailDraftEditor({
	artifact,
	onClose,
	token,
}: {
	artifact: SessionArtifact;
	onClose: () => void;
	token: string;
}) {
	const initial = useMemo(() => fieldsFromArtifact(artifact), [artifact]);
	const [fields, setFields] = useState<EditableFields>({
		bcc: initial.bcc,
		cc: initial.cc,
		subject: initial.subject,
		to: initial.to,
	});
	const [saveState, setSaveState] = useState<"error" | "idle" | "saved" | "saving">("idle");
	const [sending, setSending] = useState(false);

	const fieldsRef = useRef(fields);
	fieldsRef.current = fields;
	const bodyRef = useRef(initial.body);
	const baseUpdatedAtRef = useRef(artifact.updatedAt);
	const lastSavedRef = useRef<string | null>(serializeFields(initial));
	const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const savingRef = useRef(false);
	const persistRef = useRef<() => Promise<void>>(() => Promise.resolve());
	const editorRef = useRef<EmailBodyEditorHandle>(null);

	const snapshot = useCallback(
		(): EmailFields => ({ ...fieldsRef.current, body: bodyRef.current }),
		[],
	);

	const scheduleSave = useCallback(() => {
		if (saveTimerRef.current) {
			clearTimeout(saveTimerRef.current);
		}
		saveTimerRef.current = setTimeout(() => {
			saveTimerRef.current = null;
			void persistRef.current();
		}, AUTOSAVE_DEBOUNCE_MS);
	}, []);

	const persist = useCallback(async () => {
		if (savingRef.current) {
			return;
		}

		const current = snapshot();
		const serialized = serializeFields(current);
		if (serialized === lastSavedRef.current) {
			return;
		}

		savingRef.current = true;
		setSaveState("saving");

		try {
			const updated = await updateArtifact(token, artifact.id, {
				baseUpdatedAt: baseUpdatedAtRef.current,
				bcc: splitList(current.bcc),
				body: current.body,
				cc: splitList(current.cc),
				subject: current.subject,
				to: current.to,
			});

			baseUpdatedAtRef.current = updated.updatedAt;
			lastSavedRef.current = serialized;
			setSaveState("saved");
		} catch (error) {
			if (error instanceof MobileApiError && error.status === 409) {
				const fresh = await getArtifact(token, artifact.id)
					.then((response) => response.artifact)
					.catch(() => null);

				if (fresh) {
					const freshFields = fieldsFromArtifact(fresh);
					setFields({
						bcc: freshFields.bcc,
						cc: freshFields.cc,
						subject: freshFields.subject,
						to: freshFields.to,
					});
					bodyRef.current = freshFields.body;
					editorRef.current?.setContent(freshFields.body);
					baseUpdatedAtRef.current = fresh.updatedAt;
					lastSavedRef.current = serializeFields(freshFields);
				}

				setSaveState("idle");
			} else {
				setSaveState("error");
			}
		} finally {
			savingRef.current = false;
			if (serializeFields(snapshot()) !== lastSavedRef.current) {
				scheduleSave();
			}
		}
	}, [artifact.id, scheduleSave, snapshot, token]);

	useEffect(() => {
		persistRef.current = persist;
	}, [persist]);

	// Flush a pending save when the sheet closes / unmounts.
	useEffect(
		() => () => {
			if (saveTimerRef.current) {
				clearTimeout(saveTimerRef.current);
				void persistRef.current();
			}
		},
		[],
	);

	const updateField = useCallback(
		(key: keyof EditableFields, value: string) => {
			setFields((prev) => ({ ...prev, [key]: value }));
			scheduleSave();
		},
		[scheduleSave],
	);

	const hasRecipients =
		fields.to.trim().length > 0 || fields.cc.trim().length > 0 || fields.bcc.trim().length > 0;

	const send = useCallback(async () => {
		setSending(true);
		try {
			if (saveTimerRef.current) {
				clearTimeout(saveTimerRef.current);
				saveTimerRef.current = null;
			}
			await persistRef.current();
			await sendArtifactEmail(token, artifact.id);
			onClose();
			Alert.alert("Email sent");
		} catch (error) {
			const code = error instanceof MobileApiError ? error.code : undefined;
			if (code === "google_not_connected") {
				Alert.alert("Connect Google", "Connect your Google account to send email.");
			} else if (code === "google_scope_missing") {
				Alert.alert("Gmail permission needed", "Reconnect Google to grant send permission.");
			} else {
				Alert.alert("Couldn't send", error instanceof Error ? error.message : "Please try again.");
			}
		} finally {
			setSending(false);
		}
	}, [artifact.id, onClose, token]);

	const confirmSend = useCallback(() => {
		const to = [fields.to, fields.cc, fields.bcc].filter(Boolean).join(", ") || "the recipients";
		Alert.alert(
			"Send this email?",
			`It will be sent from your connected Google account to ${to}.`,
			[
				{ style: "cancel", text: "Cancel" },
				{ onPress: () => void send(), text: "Send" },
			],
		);
	}, [fields.bcc, fields.cc, fields.to, send]);

	return (
		<View style={styles.fill}>
			<View style={styles.fieldsArea}>
				<TextInput
					onChangeText={(value) => updateField("subject", value)}
					placeholder="Subject"
					placeholderTextColor={colors.inkSubtle}
					style={styles.subject}
					value={fields.subject}
				/>
				<RecipientsSection bcc={fields.bcc} cc={fields.cc} onChange={updateField} to={fields.to} />
			</View>

			<EmailBodyEditor
				editable
				initialMarkdown={initial.body}
				onChange={(markdown) => {
					bodyRef.current = markdown;
					scheduleSave();
				}}
				onReady={(markdown) => {
					bodyRef.current = markdown;
					lastSavedRef.current = serializeFields({ ...fieldsRef.current, body: markdown });
				}}
				ref={editorRef}
			/>

			<View style={styles.footer}>
				<SaveIndicator state={saveState} />
				<View style={styles.footerActions}>
					<FooterButton
						icon="globe"
						label="Open in Gmail"
						onPress={() => void Linking.openURL(gmailComposeUrl(snapshot()))}
						variant="secondary"
					/>
					<FooterButton
						disabled={!hasRecipients || sending}
						icon="paper-plane"
						label={sending ? "Sending…" : "Send Email"}
						onPress={confirmSend}
						variant="primary"
					/>
				</View>
			</View>
		</View>
	);
}

function SaveIndicator({ state }: { state: "error" | "idle" | "saved" | "saving" }) {
	const text =
		state === "saving"
			? "Saving…"
			: state === "saved"
				? "Saved"
				: state === "error"
					? "Couldn't save"
					: "";
	if (!text) {
		return <View style={styles.saveIndicator} />;
	}
	return <Text style={[styles.saveText, state === "error" ? styles.saveError : null]}>{text}</Text>;
}

function FooterButton({
	disabled,
	icon,
	label,
	onPress,
	variant,
}: {
	disabled?: boolean;
	icon: IconName;
	label: string;
	onPress: () => void;
	variant: "primary" | "secondary";
}) {
	const primary = variant === "primary";
	const tint = primary ? colors.primaryForeground : colors.ink;
	return (
		<Pressable
			accessibilityRole="button"
			disabled={disabled}
			onPress={onPress}
			style={({ pressed }) => [
				styles.button,
				primary ? styles.buttonPrimary : styles.buttonSecondary,
				pressed && !disabled ? styles.buttonPressed : null,
				disabled ? styles.buttonDisabled : null,
			]}
		>
			<Icon color={tint} name={icon} size={15} />
			<Text style={[styles.buttonText, { color: tint }]}>{label}</Text>
		</Pressable>
	);
}

function SentBody({ artifact }: { artifact: SessionArtifact }) {
	const fields = fieldsFromArtifact(artifact);
	return (
		<View style={styles.sentBody}>
			<View style={styles.sentBadge}>
				<Text style={styles.sentBadgeText}>SENT</Text>
			</View>
			<Text style={styles.subject}>{fields.subject || "(no subject)"}</Text>
			{fields.to ? <Text style={styles.sentMeta}>To: {fields.to}</Text> : null}
			{fields.cc ? <Text style={styles.sentMeta}>Cc: {fields.cc}</Text> : null}
			<Text style={styles.sentText}>{fields.body}</Text>
		</View>
	);
}

const styles = StyleSheet.create({
	button: {
		alignItems: "center",
		borderRadius: radii.pill,
		flexDirection: "row",
		gap: spacing.xs,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	buttonDisabled: {
		opacity: 0.5,
	},
	buttonPressed: {
		opacity: 0.7,
	},
	buttonPrimary: {
		backgroundColor: colors.primary,
	},
	buttonSecondary: {
		borderColor: colors.border,
		borderWidth: 1,
	},
	buttonText: {
		...type.small,
		fontFamily: fontFamily.medium,
	},
	errorText: {
		...type.small,
		color: colors.danger,
	},
	fieldsArea: {
		gap: spacing.xs,
		paddingBottom: spacing.sm,
		paddingHorizontal: spacing.lg,
	},
	fill: {
		alignItems: "stretch",
		flex: 1,
		justifyContent: "center",
	},
	footer: {
		alignItems: "center",
		borderTopColor: colors.border,
		borderTopWidth: 1,
		flexDirection: "row",
		gap: spacing.sm,
		justifyContent: "space-between",
		paddingHorizontal: spacing.lg,
		paddingVertical: spacing.sm,
	},
	footerActions: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.sm,
	},
	saveError: {
		color: colors.danger,
	},
	saveIndicator: {
		flex: 1,
	},
	saveText: {
		...type.extrasmall,
		color: colors.inkSubtle,
		flex: 1,
	},
	sentBadge: {
		alignSelf: "flex-start",
		backgroundColor: colors.positiveSoft,
		borderRadius: radii.pill,
		paddingHorizontal: spacing.sm,
		paddingVertical: 2,
	},
	sentBadgeText: {
		...type.extrasmall,
		color: colors.positive,
		fontFamily: fontFamily.medium,
	},
	sentBody: {
		flex: 1,
		gap: spacing.xs,
		paddingHorizontal: spacing.lg,
	},
	sentMeta: {
		...type.small,
		color: colors.inkSubtle,
	},
	sentText: {
		...type.body,
		color: colors.inkMuted,
		paddingTop: spacing.sm,
	},
	subject: {
		...type.body,
		color: colors.ink,
		fontFamily: fontFamily.medium,
		paddingVertical: spacing.xs,
	},
});
