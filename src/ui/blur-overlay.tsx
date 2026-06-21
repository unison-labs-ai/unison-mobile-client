import { BlurView } from "expo-blur";
import { StyleSheet, View } from "react-native";

import { colors } from "./theme";

// Full-screen blur + scrim for transparent-modal overlays (e.g. the composer),
// letting the screen underneath show through softened. Render it as the first
// child of an absolutely-filled container, with content layered on top.
export function BlurOverlay({ intensity = 40 }: { intensity?: number }) {
	return (
		<>
			<BlurView intensity={intensity} style={StyleSheet.absoluteFill} tint="dark" />
			<View style={[StyleSheet.absoluteFill, styles.scrim]} />
		</>
	);
}

const styles = StyleSheet.create({
	scrim: {
		// A touch of the base background deepens the blur so foreground text reads.
		backgroundColor: colors.background,
		opacity: 0.5,
	},
});
