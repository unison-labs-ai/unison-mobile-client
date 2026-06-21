import {
	automationMentionColor,
	automationMentionToken,
	CREATE_AUTOMATION_TOKEN,
	matchesSlashQuery,
} from "@unison/client-core";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Icon } from "./icons";
import { colors, opacity, radii, spacing } from "./theme";
import { fontFamily, type } from "./typography";

// The mobile slash menu: typing "/" in the composer opens this list of commands
// — "Create automation" plus a mention per existing automation (select one to
// edit it). Selecting a row inserts its agent-facing token into the composer.
// Mirrors the web slash menu; the token strings come from client-core so both
// clients stay in lockstep.

export type SlashAutomation = { description?: string | null; id: string; name: string };

type SlashItem = {
	color?: string;
	description?: string;
	id: string;
	keywords: string[];
	label: string;
	section: string;
	/** Text inserted into the composer when this row is selected. */
	token: string;
};

export function buildSlashItems(automations: SlashAutomation[]): SlashItem[] {
	const create: SlashItem = {
		id: "create-automation",
		keywords: ["automation", "routine", "schedule", "trigger", "recurring", "create", "new"],
		label: "Create automation",
		section: "Create",
		token: `${CREATE_AUTOMATION_TOKEN} `,
	};
	const mentions = automations.map<SlashItem>((automation) => ({
		color: automationMentionColor(automation.id),
		description: automation.description ?? undefined,
		id: `mention:${automation.id}`,
		keywords: [automation.name, "automation", "routine"],
		label: automation.name,
		section: "Your automations",
		token: `${automationMentionToken(automation)} `,
	}));
	return [create, ...mentions];
}

export function SlashMenu({
	automations,
	onSelect,
	query,
}: {
	automations: SlashAutomation[];
	onSelect: (token: string) => void;
	query: string;
}) {
	const items = buildSlashItems(automations).filter((item) => matchesSlashQuery(query, item));
	if (items.length === 0) {
		return null;
	}

	let lastSection: string | null = null;
	return (
		<View style={styles.menu}>
			<ScrollView keyboardShouldPersistTaps="handled" style={styles.scroll}>
				{items.map((item) => {
					const showSection = item.section !== lastSection;
					lastSection = item.section;
					return (
						<View key={item.id}>
							{showSection ? <Text style={styles.section}>{item.section}</Text> : null}
							<Pressable
								accessibilityRole="button"
								onPress={() => onSelect(item.token)}
								style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}
							>
								{item.color ? (
									<View style={[styles.dot, { backgroundColor: item.color }]} />
								) : (
									<Icon color={colors.inkMuted} name="zap" size={16} />
								)}
								<View style={styles.rowText}>
									<Text numberOfLines={1} style={styles.label}>
										{item.label}
									</Text>
									{item.description ? (
										<Text numberOfLines={1} style={styles.description}>
											{item.description}
										</Text>
									) : null}
								</View>
							</Pressable>
						</View>
					);
				})}
			</ScrollView>
		</View>
	);
}

const styles = StyleSheet.create({
	description: {
		...type.extrasmall,
		color: colors.inkSubtle,
	},
	dot: {
		borderRadius: 5,
		height: 10,
		marginLeft: 3,
		marginRight: 3,
		width: 10,
	},
	label: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	menu: {
		borderColor: colors.border,
		borderRadius: radii.md,
		borderWidth: 1,
		maxHeight: 220,
		overflow: "hidden",
	},
	row: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.sm,
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.sm,
	},
	rowPressed: {
		opacity: opacity.pressed,
	},
	rowText: {
		flex: 1,
		gap: 1,
	},
	scroll: {
		flexGrow: 0,
	},
	section: {
		...type.extrasmall,
		color: colors.inkSubtle,
		fontFamily: fontFamily.medium,
		paddingHorizontal: spacing.sm,
		paddingTop: spacing.xs,
		textTransform: "uppercase",
	},
});
