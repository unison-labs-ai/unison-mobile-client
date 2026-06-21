import type { TextStyle } from "react-native";

// In React Native each font WEIGHT is registered as its own family.
// Set `fontFamily` explicitly per style — do NOT rely on `fontWeight`
// with a custom font, it won't pick the right cut on Android.
// (Family names below match the @expo-google-fonts/geist exports.)
export const fontFamily = {
	regular: "Geist_400Regular",
	medium: "Geist_500Medium",
	semibold: "Geist_600SemiBold",
	bold: "Geist_700Bold",
} as const;

// Typescale. Token name = `type-` + key (e.g. `type.h1` => "type-h1").
// Sizes are in dp (React Native unitless) and tuned for mobile.
// Headings are Geist Medium with no tracking — the same calm weight the web
// client's .type-h* classes use, so titles read identically across clients.
export const type = {
	extrasmall: {
		fontFamily: fontFamily.medium,
		fontSize: 12,
		lineHeight: 16,
		letterSpacing: 0.3, // labels/eyebrows read better with a little tracking
	},
	small: {
		fontFamily: fontFamily.regular,
		fontSize: 14,
		lineHeight: 20,
	},
	body: {
		fontFamily: fontFamily.regular,
		fontSize: 16, // 16 is the mobile readability floor for body copy
		lineHeight: 24,
	},
	h6: {
		fontFamily: fontFamily.medium,
		fontSize: 18,
		lineHeight: 24,
	},
	h5: {
		fontFamily: fontFamily.medium,
		fontSize: 20,
		lineHeight: 26,
	},
	h4: {
		fontFamily: fontFamily.medium,
		fontSize: 24,
		lineHeight: 30,
	},
	h3: {
		fontFamily: fontFamily.medium,
		fontSize: 28,
		lineHeight: 34,
	},
	h2: {
		fontFamily: fontFamily.medium,
		fontSize: 32,
		lineHeight: 38,
	},
	h1: {
		fontFamily: fontFamily.medium,
		fontSize: 40,
		lineHeight: 46,
	},
} as const satisfies Record<string, TextStyle>;
