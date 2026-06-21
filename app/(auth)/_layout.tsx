import { Redirect, Stack } from "expo-router";

import { useAuth } from "../../src/features/auth/auth-context";
import { LoadingScreen } from "../../src/ui/components";

export default function AuthLayout() {
	const { session, status } = useAuth();

	if (status === "loading") {
		return <LoadingScreen label="Restoring session" />;
	}

	if (session && status !== "signed_out") {
		return <Redirect href="/" />;
	}

	return <Stack screenOptions={{ headerShown: false }} />;
}
