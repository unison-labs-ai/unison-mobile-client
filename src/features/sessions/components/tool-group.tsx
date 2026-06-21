import { toolGroupMode, toolGroupTitle, visibleTools } from "@unison/client-core";
import { useState } from "react";
import { LayoutAnimation, Pressable, StyleSheet, View } from "react-native";

import { Icon } from "../../../ui/icons";
import { colors, opacity, spacing } from "../../../ui/theme";
import { type } from "../../../ui/typography";
import type { ToolPart } from "../parts";
import { ShimmerText } from "./shimmer-text";
import { ToolCard } from "./tool-card";

// A run of consecutive tool calls collapsed into one accordion (Claude-Cowork
// style). The header is a deterministic per-toolset title (never the agent-facing
// description). While the group is the live, streaming block it shows only the
// most-recent calls as a sliding window; once a later block arrives (or on
// reload) it collapses to the header. A manual expand is sticky and survives the
// auto-collapse. See docs/plans/2026-06-17-tool-call-streaming-visualization.md.
export function ToolGroup({ isActive, tools }: { isActive: boolean; tools: ToolPart[] }) {
	const [userExpanded, setUserExpanded] = useState(false);
	const mode = toolGroupMode({ isActive, userExpanded });
	const visible = visibleTools(tools, mode);
	const title = toolGroupTitle(tools.map((tool) => tool.tool));
	const running =
		isActive && tools.some((tool) => tool.status === "pending" || tool.status === "running");

	const toggle = () => {
		LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
		setUserExpanded((value) => !value);
	};

	return (
		<View>
			<Pressable
				accessibilityRole="button"
				onPress={toggle}
				style={({ pressed }) => [styles.header, pressed ? styles.pressed : null]}
			>
				<ShimmerText active={running} numberOfLines={1} style={styles.title}>
					{title}
				</ShimmerText>
				<Icon
					color={colors.inkSubtle}
					name={userExpanded ? "chevron-down" : "chevron-right"}
					size={14}
				/>
			</Pressable>
			{visible.length > 0 ? (
				<View style={styles.rows}>
					{visible.map((tool) => (
						<ToolCard key={tool.callId} tool={tool} />
					))}
				</View>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	header: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.sm,
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.xs,
	},
	pressed: {
		opacity: opacity.pressed,
	},
	rows: {
		borderLeftColor: colors.border,
		borderLeftWidth: 1,
		marginLeft: spacing.sm,
		paddingLeft: spacing.xs,
	},
	title: {
		...type.small,
		color: colors.inkMuted,
		flex: 1,
	},
});
