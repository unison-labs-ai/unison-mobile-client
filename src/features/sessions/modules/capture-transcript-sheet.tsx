import type { Capture, CaptureTranscriptResponse } from "@unison/contracts";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";

import { getCapture, getCaptureTranscript } from "../../../lib/api";
import { BottomSheet } from "../../../ui/bottom-sheet";
import { colors, spacing } from "../../../ui/theme";
import { type } from "../../../ui/typography";
import { useAuth } from "../../auth/auth-context";

// The capture transcript drawer: tapping a recording chip slides this up over
// the chat to show the recording's full raw transcript, read-only. Built on the
// shared BottomSheet shell so captures and drafts open the same way. The
// transcript is fetched on open and never embedded in the session, which is what
// keeps the seed message small.

function formatWhen(value: string | null): string | null {
	if (!value) {
		return null;
	}

	const date = new Date(value);

	if (Number.isNaN(date.getTime())) {
		return null;
	}

	return date.toLocaleString(undefined, {
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		month: "short",
	});
}

function formatDuration(durationMs: number | null): string | null {
	if (!durationMs || durationMs <= 0) {
		return null;
	}

	const totalSeconds = Math.round(durationMs / 1000);
	const minutes = Math.floor(totalSeconds / 60);

	return minutes > 0 ? `${minutes} min` : `${totalSeconds}s`;
}

export function CaptureTranscriptSheet({
	captureId,
	onClose,
	visible,
}: {
	captureId: string | null;
	onClose: () => void;
	visible: boolean;
}) {
	const { session } = useAuth();
	const token = session?.access_token ?? null;

	const [capture, setCapture] = useState<Capture | null>(null);
	const [transcript, setTranscript] = useState("");
	const [status, setStatus] = useState<"error" | "idle" | "loading">("idle");

	useEffect(() => {
		if (!visible || !captureId || !token) {
			return;
		}

		let cancelled = false;
		setStatus("loading");
		setCapture(null);
		setTranscript("");

		Promise.all([getCapture(token, captureId), getCaptureTranscript({ captureId, token })])
			.then(([loadedCapture, loadedTranscript]: [Capture, CaptureTranscriptResponse]) => {
				if (cancelled) {
					return;
				}

				setCapture(loadedCapture);
				setTranscript(
					loadedTranscript.transcript.trim() || loadedCapture.transcriptText?.trim() || "",
				);
				setStatus("idle");
			})
			.catch(() => {
				if (!cancelled) {
					setStatus("error");
				}
			});

		return () => {
			cancelled = true;
		};
	}, [visible, captureId, token]);

	const title = capture?.title?.trim() || "Recording";
	const meta = [formatWhen(capture?.createdAt ?? null), formatDuration(capture?.durationMs ?? null)]
		.filter(Boolean)
		.join(" · ");

	return (
		<BottomSheet onClose={onClose} title={title} visible={visible}>
			{status === "loading" ? (
				<View style={styles.fill}>
					<ActivityIndicator color={colors.inkSubtle} />
				</View>
			) : status === "error" ? (
				<View style={styles.fill}>
					<Text style={styles.errorText}>Couldn't load this transcript.</Text>
				</View>
			) : (
				<>
					{meta ? (
						<View style={styles.metaRow}>
							<Text style={styles.meta}>{meta}</Text>
						</View>
					) : null}
					<ScrollView contentContainerStyle={styles.transcriptBody} style={styles.scroll}>
						<Text style={styles.transcript}>
							{transcript || "No transcript was saved for this recording."}
						</Text>
					</ScrollView>
				</>
			)}
		</BottomSheet>
	);
}

const styles = StyleSheet.create({
	errorText: {
		...type.small,
		color: colors.danger,
	},
	fill: {
		alignItems: "stretch",
		flex: 1,
		justifyContent: "center",
	},
	meta: {
		...type.small,
		color: colors.inkSubtle,
	},
	metaRow: {
		paddingBottom: spacing.sm,
		paddingHorizontal: spacing.lg,
	},
	scroll: {
		flex: 1,
	},
	transcript: {
		...type.body,
		color: colors.inkMuted,
	},
	transcriptBody: {
		paddingHorizontal: spacing.lg,
		paddingTop: spacing.xs,
	},
});
