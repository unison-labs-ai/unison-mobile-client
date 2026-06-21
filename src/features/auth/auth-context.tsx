import { GoogleSignin } from "@react-native-google-signin/google-signin";
import type { Session } from "@supabase/supabase-js";
import {
	type BootstrapResponse,
	bootstrapResponseSchema,
	googleWorkspaceScopes,
	type MobileDevice,
} from "@unison/contracts";
import * as Linking from "expo-linking";
import {
	createContext,
	type PropsWithChildren,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { AppState, Platform } from "react-native";

import {
	authorizeGoogleWithCode,
	bootstrapMobileAccount,
	deleteMobileDevice,
	getPrivacySettings,
	heartbeatMobileDevice,
	registerMobileDevice,
	updateMobileDevice,
} from "../../lib/api";
import { hasSupabaseConfig, mobileEnv } from "../../lib/env";
import { appStorage } from "../../lib/storage";
import { buildDeviceRegistration, buildDeviceUpdate } from "../device/device";
import { supabase } from "./supabase";

const bootstrapStorageKey = "unison.bootstrap";

type AuthStatus = "bootstrapping" | "error" | "loading" | "ready" | "signed_out";

type AuthContextValue = {
	bootstrap: BootstrapResponse | null;
	device: MobileDevice | null;
	error: string | null;
	handleAuthCallback(url: string): Promise<void>;
	isConfigured: boolean;
	refresh(): void;
	session: Session | null;
	signInWithGoogle(): Promise<void>;
	signOut(): Promise<void>;
	status: AuthStatus;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function callbackParams(url: string): URLSearchParams {
	const parsed = new URL(url);
	const params = new URLSearchParams(parsed.search);
	const hash = parsed.hash.replace(/^#/, "");

	if (hash.length > 0) {
		for (const [key, value] of new URLSearchParams(hash)) {
			params.set(key, value);
		}
	}

	return params;
}

let googleConfigured = false;

function googleAuthTokens(response: unknown): {
	idToken: string | null;
	serverAuthCode: string | null;
} {
	if (typeof response !== "object" || response === null) {
		return { idToken: null, serverAuthCode: null };
	}

	const record = response as {
		data?: { idToken?: unknown; serverAuthCode?: unknown };
		idToken?: unknown;
		serverAuthCode?: unknown;
	};
	const idToken = record.idToken ?? record.data?.idToken;
	const serverAuthCode = record.serverAuthCode ?? record.data?.serverAuthCode;

	return {
		idToken: typeof idToken === "string" && idToken.length > 0 ? idToken : null,
		serverAuthCode:
			typeof serverAuthCode === "string" && serverAuthCode.length > 0 ? serverAuthCode : null,
	};
}

function configureGoogleSignIn(): boolean {
	if (!mobileEnv.googleWebClientId) {
		return false;
	}

	if (!googleConfigured) {
		GoogleSignin.configure({
			iosClientId: mobileEnv.googleIosClientId || undefined,
			offlineAccess: true,
			scopes: [...googleWorkspaceScopes],
			webClientId: mobileEnv.googleWebClientId,
		});
		googleConfigured = true;
	}

	return true;
}

async function googleSignInTokens(): Promise<{
	idToken: string;
	serverAuthCode: string;
}> {
	if (Platform.OS !== "ios" && Platform.OS !== "android") {
		throw new Error("Google sign-in is only available on iOS and Android.");
	}

	if (!configureGoogleSignIn()) {
		throw new Error("Google sign-in is not configured.");
	}

	if (Platform.OS === "android") {
		await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
	}

	const response = await GoogleSignin.signIn();
	const { idToken, serverAuthCode } = googleAuthTokens(response);

	if (!idToken) {
		throw new Error("Google did not return an identity token.");
	}

	if (!serverAuthCode) {
		throw new Error("Google did not return a server authorization code.");
	}

	return { idToken, serverAuthCode };
}

async function loadCachedBootstrap(): Promise<BootstrapResponse | null> {
	const value = await appStorage.getItem(bootstrapStorageKey);

	if (!value) {
		return null;
	}

	const parsed = bootstrapResponseSchema.safeParse(JSON.parse(value) as unknown);

	return parsed.success ? parsed.data : null;
}

async function saveBootstrap(bootstrap: BootstrapResponse): Promise<void> {
	await appStorage.setItem(bootstrapStorageKey, JSON.stringify(bootstrap));
}

function errorMessage(error: unknown): string {
	if (error instanceof Error) {
		return error.message;
	}

	return String(error);
}

export function AuthProvider({ children }: PropsWithChildren) {
	const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
	const [device, setDevice] = useState<MobileDevice | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [refreshCount, setRefreshCount] = useState(0);
	const [session, setSession] = useState<Session | null>(null);
	const [status, setStatus] = useState<AuthStatus>("loading");
	const pendingGoogleServerAuthCode = useRef<string | null>(null);
	// Latest-session ref so the account-sync effect can read the freshest access
	// token without re-subscribing on every token rotation (see the effect below).
	const sessionRef = useRef<Session | null>(session);
	sessionRef.current = session;
	const isConfigured = hasSupabaseConfig() && mobileEnv.googleWebClientId.length > 0;

	const handleAuthCallback = useCallback(async (url: string) => {
		const params = callbackParams(url);
		const code = params.get("code");
		const accessToken = params.get("access_token");
		const refreshToken = params.get("refresh_token");

		setError(null);

		if (code) {
			const { data, error: callbackError } = await supabase.auth.exchangeCodeForSession(code);

			if (callbackError) {
				throw callbackError;
			}

			setSession(data.session);
			return;
		}

		if (accessToken && refreshToken) {
			const { data, error: callbackError } = await supabase.auth.setSession({
				access_token: accessToken,
				refresh_token: refreshToken,
			});

			if (callbackError) {
				throw callbackError;
			}

			setSession(data.session);
		}
	}, []);

	useEffect(() => {
		let mounted = true;

		async function restore() {
			if (!isConfigured) {
				setStatus("signed_out");
				return;
			}

			const cached = await loadCachedBootstrap().catch(() => null);
			const { data, error: restoreError } = await supabase.auth.getSession();

			if (!mounted) {
				return;
			}

			if (cached) {
				setBootstrap(cached);
			}

			if (restoreError) {
				setError(restoreError.message);
			}

			setSession(data.session);
			setStatus(data.session ? "bootstrapping" : "signed_out");
		}

		void restore();

		const authSubscription = supabase.auth.onAuthStateChange((_event, nextSession) => {
			if (!mounted) {
				return;
			}

			setSession(nextSession);
			setStatus(nextSession ? "bootstrapping" : "signed_out");
		});
		const linkingSubscription = Linking.addEventListener("url", ({ url }) => {
			void handleAuthCallback(url).catch((callbackError) => {
				setError(errorMessage(callbackError));
				setStatus("error");
			});
		});

		return () => {
			mounted = false;
			authSubscription.data.subscription.unsubscribe();
			linkingSubscription.remove();
		};
	}, [handleAuthCallback, isConfigured]);

	// Re-sync the account when the signed-in USER changes (or an explicit refresh()
	// is requested) — NOT on every token rotation. Supabase mints a fresh `session`
	// object on each TOKEN_REFRESHED (~hourly), and keying this heavy chain (account
	// bootstrap + privacy + device register + heartbeat) on the `session` identity
	// re-ran all of it every hour and twice on cold start (restore + INITIAL_SESSION).
	// Key on the user id and read the freshest token from the ref instead.
	const userId = session?.user.id ?? null;

	useEffect(() => {
		void refreshCount;

		let cancelled = false;

		async function syncAccount() {
			const activeSession = sessionRef.current;

			// `userId` is the trigger for this effect; when it clears (sign-out) drop the
			// derived account state. The session ref is consistent with it by construction.
			if (!userId || !activeSession) {
				setBootstrap(null);
				setDevice(null);
				return;
			}

			const token = activeSession.access_token;

			setError(null);
			setStatus("bootstrapping");

			try {
				// Only the account bootstrap gates first paint — Home needs the profile
				// (greeting/name). Everything else is moved off the critical path below.
				const nextBootstrap = await bootstrapMobileAccount({
					timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
					token,
				});

				const googleServerAuthCode = pendingGoogleServerAuthCode.current;

				if (googleServerAuthCode) {
					await authorizeGoogleWithCode({ code: googleServerAuthCode, token });
					pendingGoogleServerAuthCode.current = null;
				}

				if (cancelled) {
					return;
				}

				await saveBootstrap(nextBootstrap);
				setBootstrap(nextBootstrap);
				setStatus("ready");
			} catch (syncError) {
				if (cancelled) {
					return;
				}

				const message = errorMessage(syncError);
				setError(message);
				setStatus("error");
				return;
			}

			// Device registration is best-effort and runs AFTER the app is interactive:
			// `buildDeviceRegistration` can fire the OS notification-permission prompt
			// (resolvePushState), which must never block the app behind a modal on the
			// loading screen. Privacy + heartbeat ride along since they only feed device
			// metadata; a failure here doesn't fault the session.
			void (async () => {
				try {
					const [privacy, draft] = await Promise.all([
						getPrivacySettings(token),
						buildDeviceRegistration(),
					]);

					if (cancelled || !draft) {
						return;
					}

					const nextDevice = await registerMobileDevice(token, {
						...draft,
						metadata: {
							...draft.metadata,
							privacyRawAudioRetention: privacy.rawAudioRetention,
						},
					});

					if (cancelled) {
						return;
					}

					await heartbeatMobileDevice({ deviceId: nextDevice.id, token });

					if (!cancelled) {
						setDevice(nextDevice);
					}
				} catch {
					// Push registration is non-critical to using the app — swallow and
					// let the AppState re-sync (request:false) try again on next foreground.
				}
			})();
		}

		void syncAccount();

		return () => {
			cancelled = true;
		};
	}, [userId, refreshCount]);

	// Device step 5: reflect OS notification-permission changes. When the user
	// flips the setting in OS settings and returns to the app, re-read the push
	// state and PATCH the device if the permission status or token changed.
	useEffect(() => {
		if (!device || !session) {
			return;
		}

		const currentStatus =
			typeof device.metadata.notificationStatus === "string"
				? device.metadata.notificationStatus
				: undefined;

		const subscription = AppState.addEventListener("change", (nextState) => {
			if (nextState !== "active") {
				return;
			}

			void (async () => {
				const update = await buildDeviceUpdate().catch(() => null);

				if (!update) {
					return;
				}

				if (
					update.metadata.notificationStatus === currentStatus &&
					update.pushToken === device.pushToken
				) {
					return;
				}

				try {
					const updated = await updateMobileDevice({
						deviceId: device.id,
						request: {
							...update,
							metadata: {
								...device.metadata,
								...update.metadata,
							},
						},
						token: session.access_token,
					});
					setDevice(updated);
				} catch {
					// Best-effort: a permission re-sync failure must not break the app.
				}
			})();
		});

		return () => {
			subscription.remove();
		};
	}, [device, session]);

	const value = useMemo<AuthContextValue>(
		() => ({
			bootstrap,
			device,
			error,
			handleAuthCallback,
			isConfigured,
			refresh: () => setRefreshCount((count) => count + 1),
			session,
			async signInWithGoogle() {
				setError(null);
				const { idToken, serverAuthCode } = await googleSignInTokens();
				pendingGoogleServerAuthCode.current = serverAuthCode;

				const { data, error: signInError } = await supabase.auth.signInWithIdToken({
					provider: "google",
					token: idToken,
				});

				if (signInError) {
					pendingGoogleServerAuthCode.current = null;
					throw signInError;
				}

				setSession(data.session);
			},
			async signOut() {
				if (device && session) {
					await deleteMobileDevice({
						deviceId: device.id,
						token: session.access_token,
					}).catch(() => undefined);
				}

				await supabase.auth.signOut();
				await GoogleSignin.signOut().catch(() => undefined);
				await appStorage.removeItem(bootstrapStorageKey);
				setBootstrap(null);
				setDevice(null);
				setSession(null);
				setStatus("signed_out");
			},
			status,
		}),
		[bootstrap, device, error, handleAuthCallback, isConfigured, session, status],
	);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
	const value = useContext(AuthContext);

	if (!value) {
		throw new Error("useAuth must be used inside AuthProvider.");
	}

	return value;
}
