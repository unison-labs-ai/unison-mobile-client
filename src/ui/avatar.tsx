import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import { colors } from "./theme";
import { fontFamily } from "./typography";

function initialsFrom(name?: string | null): string {
	if (!name) {
		return "?";
	}

	const parts = name.trim().split(/\s+/).filter(Boolean);
	const first = parts[0] ?? "";

	if (parts.length === 0) {
		return "?";
	}

	if (parts.length === 1) {
		return first.slice(0, 2).toUpperCase();
	}

	const last = parts[parts.length - 1] ?? "";

	return ((first[0] ?? "") + (last[0] ?? "")).toUpperCase();
}

// Profile image with an initials fallback when no avatar URL is available.
export function Avatar({
	name,
	size = 34,
	source,
}: {
	name?: string | null;
	size?: number;
	source?: string | null;
}) {
	const dimension = { borderRadius: size / 2, height: size, width: size };

	if (source) {
		return (
			<Image
				cachePolicy="memory-disk"
				recyclingKey={source}
				source={source}
				style={[styles.image, dimension]}
			/>
		);
	}

	return (
		<View style={[styles.fallback, dimension]}>
			<Text style={[styles.initials, { fontSize: size * 0.4 }]}>{initialsFrom(name)}</Text>
		</View>
	);
}

const styles = StyleSheet.create({
	fallback: {
		alignItems: "center",
		backgroundColor: colors.surface,
		justifyContent: "center",
	},
	image: {
		backgroundColor: colors.surface,
	},
	initials: {
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
});
