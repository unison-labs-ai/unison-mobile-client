import { ScrollView, StyleSheet } from "react-native";

import { Chip } from "../../../ui/chip";
import { spacing } from "../../../ui/theme";

// Horizontally scrollable prompt suggestions shown above the composer in the
// overlay. The list is static for now; server-provided suggestions land later.
export function SuggestionChips({
	onSelect,
	suggestions,
}: {
	onSelect?: (suggestion: string) => void;
	suggestions: string[];
}) {
	return (
		<ScrollView
			contentContainerStyle={styles.content}
			horizontal
			keyboardShouldPersistTaps="handled"
			showsHorizontalScrollIndicator={false}
		>
			{suggestions.map((suggestion) => (
				<Chip key={suggestion} label={suggestion} onPress={() => onSelect?.(suggestion)} />
			))}
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	content: {
		gap: spacing.sm,
		paddingHorizontal: spacing.lg,
	},
});
