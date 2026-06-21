import { toolRowLabel } from "@unison/client-core";
import { useState } from "react";
import {
	ActivityIndicator,
	LayoutAnimation,
	Pressable,
	StyleSheet,
	Text,
	View,
} from "react-native";

import { Icon } from "../../../ui/icons";
import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { type } from "../../../ui/typography";
import type { ToolPart } from "../parts";
import { summarizeToolResult, toolPresentation } from "../tool-registry";
import { ShimmerText } from "./shimmer-text";

// A tool call rendered as a Town.com-style card: a clean collapsed header row
// (icon + past-tense label + status/count) that taps to reveal a per-tool body
// with the args/results. While the tool runs the title shimmers and a spinner
// shows; the row can't be toggled until it completes (OpenCode's
// pending-can't-toggle). See plan §3 / §8.1.
export function ToolCard({ tool }: { tool: ToolPart }) {
	const presentation = toolPresentation(tool.tool);
	const running = tool.status === "pending" || tool.status === "running";
	const [open, setOpen] = useState(() => presentation.defaultOpen?.(tool) ?? false);
	const title = toolRowLabel(tool.tool);
	const count = summarizeToolResult(tool);
	const showBody = open && !running && Boolean(presentation.body);
	const raised = running || showBody;

	const toggle = () => {
		if (running) {
			return;
		}

		LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
		setOpen((value) => !value);
	};

	return (
		<View style={[styles.card, raised ? styles.cardRaised : null]}>
			<Pressable
				accessibilityRole="button"
				disabled={running}
				onPress={toggle}
				style={({ pressed }) => [styles.header, pressed && !running ? styles.pressed : null]}
			>
				<Icon color={colors.inkMuted} name={presentation.icon} size={14} />
				<ShimmerText active={running} numberOfLines={1} style={styles.label}>
					{title}
				</ShimmerText>
				{running ? (
					<ActivityIndicator color={colors.inkSubtle} size="small" />
				) : (
					<View style={styles.trailing}>
						{count ? (
							<Text style={[styles.count, tool.status === "error" ? styles.countError : null]}>
								{count}
							</Text>
						) : null}
						{presentation.body ? (
							<Icon
								color={colors.inkSubtle}
								name={open ? "chevron-down" : "chevron-right"}
								size={14}
							/>
						) : null}
					</View>
				)}
			</Pressable>
			{showBody ? <View style={styles.body}>{presentation.body?.(tool)}</View> : null}
		</View>
	);
}

const styles = StyleSheet.create({
	body: {
		paddingBottom: spacing.md,
		paddingLeft: spacing.xl,
		paddingRight: spacing.md,
		paddingTop: spacing.xs,
	},
	card: {
		borderRadius: radii.md,
		overflow: "hidden",
	},
	cardRaised: {
		backgroundColor: colors.surfaceMuted,
	},
	count: {
		...type.extrasmall,
		color: colors.inkSubtle,
	},
	countError: {
		color: colors.danger,
	},
	header: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.sm,
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.xs,
	},
	label: {
		...type.small,
		color: colors.inkMuted,
		flex: 1,
	},
	pressed: {
		opacity: opacity.pressed,
	},
	trailing: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.xs,
	},
});
