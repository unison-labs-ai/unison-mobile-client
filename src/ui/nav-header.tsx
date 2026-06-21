import { router } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { headerBarPaddingTop } from "./header-layout";
import { IconButton } from "./icon-button";
import { colors, spacing } from "./theme";
import { type } from "./typography";

// Header for pushed "card" screens (Settings, Session view). A back chevron in
// the top-left returns to the previous screen; the title sits centered. The
// right slot is balanced by a spacer so the title stays optically centered
// whether or not an action is present.
export function NavHeader({
	onBack,
	right,
	title,
}: {
	onBack?: () => void;
	right?: ReactNode;
	title: string;
}) {
	const insets = useSafeAreaInsets();

	return (
		<View style={[styles.bar, { paddingTop: headerBarPaddingTop(insets.top) }]}>
			<IconButton
				accessibilityLabel="Go back"
				background={colors.surface}
				diameter={36}
				name="chevron-left"
				onPress={onBack ?? (() => router.back())}
			/>
			<Text numberOfLines={1} style={styles.title}>
				{title}
			</Text>
			<View style={styles.right}>{right}</View>
		</View>
	);
}

const styles = StyleSheet.create({
	bar: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.sm,
		paddingHorizontal: spacing.lg,
		paddingBottom: spacing.sm,
	},
	right: {
		alignItems: "flex-end",
		minWidth: 36,
	},
	title: {
		...type.h6,
		color: colors.ink,
		flex: 1,
		textAlign: "center",
	},
});
