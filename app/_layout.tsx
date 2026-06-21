import "react-native-gesture-handler";
import "react-native-reanimated";
import "react-native-url-polyfill/auto";

import {
	Geist_400Regular,
	Geist_500Medium,
	Geist_600SemiBold,
	Geist_700Bold,
	useFonts,
} from "@expo-google-fonts/geist";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider } from "../src/features/auth/auth-context";
import { initCrashReporting, withCrashReporting } from "../src/lib/crash-reporting";
import { persistOptions, queryClient } from "../src/lib/query-client";
import { colors } from "../src/ui/theme";

initCrashReporting();

// Keep the native splash screen up until fonts are ready.
void SplashScreen.preventAutoHideAsync();

function RootLayout() {
	const [fontsLoaded, fontError] = useFonts({
		Geist_400Regular,
		Geist_500Medium,
		Geist_600SemiBold,
		Geist_700Bold,
	});

	useEffect(() => {
		if (fontsLoaded || fontError) {
			void SplashScreen.hideAsync();
		}
	}, [fontsLoaded, fontError]);

	// Hold on the splash screen until fonts resolve (loaded or failed).
	if (!fontsLoaded && !fontError) {
		return null;
	}

	return (
		<GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
			<SafeAreaProvider>
				<PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
					<AuthProvider>
						<Stack screenOptions={{ headerShown: false }} />
						<StatusBar style="light" />
					</AuthProvider>
				</PersistQueryClientProvider>
			</SafeAreaProvider>
		</GestureHandlerRootView>
	);
}

export default withCrashReporting(RootLayout);
