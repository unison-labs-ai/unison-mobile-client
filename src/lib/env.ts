export const mobileEnv = {
	apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? "http://localhost:3000",
	googleAndroidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? "",
	googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? "",
	googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "",
	sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN ?? "",
	sentryEnvironment: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT ?? "development",
	supabasePublishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
	supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
} as const;

export function hasSupabaseConfig(): boolean {
	return mobileEnv.supabaseUrl.length > 0 && mobileEnv.supabasePublishableKey.length > 0;
}
