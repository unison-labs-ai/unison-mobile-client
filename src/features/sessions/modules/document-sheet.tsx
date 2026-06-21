import type { DocumentRecord } from "@unison/contracts";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";

import { getDocument } from "../../../lib/api";
import { BottomSheet } from "../../../ui/bottom-sheet";
import { colors, spacing } from "../../../ui/theme";
import { type } from "../../../ui/typography";
import { useAuth } from "../../auth/auth-context";
import { AssistantMarkdown } from "../components/assistant-markdown";

// The document viewer drawer: tapping a document in the artifacts sheet slides
// this up over the chat to read the document's markdown, read-only. Built on the
// shared BottomSheet shell so every artifact opens the same way. Editing
// documents stays on web for now; this is a faithful reader.

export function DocumentSheet({
	documentId,
	onClose,
	visible,
}: {
	documentId: string | null;
	onClose: () => void;
	visible: boolean;
}) {
	const { session } = useAuth();
	const token = session?.access_token ?? null;

	const [document, setDocument] = useState<DocumentRecord | null>(null);
	const [status, setStatus] = useState<"error" | "idle" | "loading">("idle");

	useEffect(() => {
		if (!visible || !documentId || !token) {
			return;
		}

		let cancelled = false;
		setStatus("loading");
		setDocument(null);

		getDocument(token, documentId)
			.then((loaded) => {
				if (!cancelled) {
					setDocument(loaded);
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
	}, [visible, documentId, token]);

	return (
		<BottomSheet onClose={onClose} title={document?.title} visible={visible}>
			{status === "loading" ? (
				<View style={styles.fill}>
					<ActivityIndicator color={colors.inkSubtle} />
				</View>
			) : status === "error" || !document ? (
				<View style={styles.fill}>
					<Text style={styles.errorText}>Couldn't load this document.</Text>
				</View>
			) : (
				<ScrollView contentContainerStyle={styles.body} style={styles.scroll}>
					{document.content.trim().length > 0 ? (
						<AssistantMarkdown text={document.content} />
					) : (
						<Text style={styles.empty}>This document is empty.</Text>
					)}
				</ScrollView>
			)}
		</BottomSheet>
	);
}

const styles = StyleSheet.create({
	body: {
		paddingHorizontal: spacing.lg,
		paddingTop: spacing.xs,
	},
	empty: {
		...type.body,
		color: colors.inkSubtle,
	},
	errorText: {
		...type.small,
		color: colors.danger,
	},
	fill: {
		alignItems: "stretch",
		flex: 1,
		justifyContent: "center",
	},
	scroll: {
		flex: 1,
	},
});
