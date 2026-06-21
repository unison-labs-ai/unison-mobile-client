// Dynamic Expo config — selects the app variant (bundle id, name, deep-link scheme, and
// the Google OAuth redirect scheme) from APP_VARIANT, which each EAS build profile sets in
// eas.json. This lets the staging and production apps install side-by-side, each pinned to
// its own backend and its own App Store Connect / TestFlight app.
// See docs/plans/mobile-app-variants.md.

const VARIANT = process.env.APP_VARIANT ?? "production";

const VARIANTS = {
	development: {
		name: "Unison (Dev)",
		bundleId: "com.unison.mobilebrain.dev",
		scheme: "unison-dev",
	},
	staging: {
		name: "Unison (Staging)",
		bundleId: "com.unison.mobilebrain.staging",
		scheme: "unison-staging",
	},
	production: {
		name: "Unison",
		bundleId: "com.unison.mobilebrain",
		scheme: "unison",
	},
};

const variant = VARIANTS[VARIANT] ?? VARIANTS.production;

// Google Sign-In needs the reverse-client-id URL scheme, derived from the per-variant iOS
// OAuth client id (set per profile in eas.json). The native iOS client is bundle-scoped, so
// each variant has its own; the web client id (the ID-token audience Supabase verifies)
// stays shared, so no Supabase change is needed per variant.
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? "";
const iosUrlScheme = `com.googleusercontent.apps.${iosClientId.replace(".apps.googleusercontent.com", "")}`;

const GOOGLE_SIGNIN_PLUGIN = "@react-native-google-signin/google-signin";

export default ({ config }) => ({
	...config,
	name: variant.name,
	scheme: variant.scheme,
	ios: {
		...config.ios,
		bundleIdentifier: variant.bundleId,
	},
	android: {
		...config.android,
		package: variant.bundleId,
	},
	plugins: config.plugins.map((plugin) =>
		Array.isArray(plugin) && plugin[0] === GOOGLE_SIGNIN_PLUGIN
			? [plugin[0], { iosUrlScheme }]
			: plugin,
	),
});
