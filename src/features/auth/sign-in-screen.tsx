import { Redirect } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { GoogleLogo } from "../../ui/brand/google-logo";
import { UnisonWordmark } from "../../ui/brand/unison-wordmark";
import { InfoPanel } from "../../ui/components";
import { colors, spacing } from "../../ui/theme";
import { useAuth } from "./auth-context";
import { SocialSignInButton } from "./components/social-sign-in-button";

// Sign-in. Google is the only live provider today; Apple and Email are part of
// the design but are added once their flows exist (no placeholder stubs here).
export function SignInScreen() {
	const { error: authError, isConfigured, session, signInWithGoogle, status } = useAuth();
	const [localError, setLocalError] = useState<string | null>(null);
	const [working, setWorking] = useState(false);

	if (session && status !== "signed_out") {
		return <Redirect href="/" />;
	}

	async function submitGoogle() {
		setWorking(true);
		setLocalError(null);

		try {
			await signInWithGoogle();
		} catch (error) {
			setLocalError(error instanceof Error ? error.message : String(error));
		} finally {
			setWorking(false);
		}
	}

	const disabled = working || !isConfigured;

	return (
		<SafeAreaView edges={["top", "bottom"]} style={styles.safe}>
			<View style={styles.header}>
				<UnisonWordmark width={140} />
			</View>
			<View style={styles.center}>
				{isConfigured ? null : (
					<InfoPanel
						body="Set EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID before signing in."
						title="Auth env missing"
						tone="warning"
					/>
				)}
				<SocialSignInButton
					disabled={disabled}
					icon={<GoogleLogo size={20} />}
					label="Sign in with Google"
					onPress={submitGoogle}
				/>
				{localError || authError ? (
					<InfoPanel body={localError ?? authError ?? ""} title="Auth error" tone="warning" />
				) : null}
			</View>
		</SafeAreaView>
	);
}

const styles = StyleSheet.create({
	center: {
		flex: 1,
		gap: spacing.md,
		justifyContent: "center",
		paddingHorizontal: spacing.lg,
	},
	header: {
		alignItems: "center",
		paddingTop: spacing.xl * 2,
	},
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
});
