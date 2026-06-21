import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useEffect, useState } from "react";

import { useAuth } from "../../src/features/auth/auth-context";
import { InfoPanel, LoadingScreen } from "../../src/ui/components";

export default function AuthCallbackScreen() {
	const currentUrl = Linking.useURL();
	const { handleAuthCallback } = useAuth();
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		let cancelled = false;

		async function complete() {
			const url = currentUrl ?? (await Linking.getInitialURL());

			if (!url) {
				return;
			}

			try {
				await handleAuthCallback(url);

				if (!cancelled) {
					router.replace("/");
				}
			} catch (callbackError) {
				if (!cancelled) {
					setError(callbackError instanceof Error ? callbackError.message : String(callbackError));
				}
			}
		}

		void complete();

		return () => {
			cancelled = true;
		};
	}, [currentUrl, handleAuthCallback]);

	if (error) {
		return <InfoPanel body={error} title="Could not complete sign in" tone="warning" />;
	}

	return <LoadingScreen label="Completing sign in" />;
}
