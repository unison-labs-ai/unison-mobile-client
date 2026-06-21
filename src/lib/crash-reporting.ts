import * as Sentry from "@sentry/react-native";
import type { ComponentType } from "react";

import { mobileEnv } from "./env";

let initialized = false;

export function initCrashReporting(): void {
	if (initialized || !mobileEnv.sentryDsn) {
		return;
	}

	Sentry.init({
		dsn: mobileEnv.sentryDsn,
		enableAutoSessionTracking: true,
		environment: mobileEnv.sentryEnvironment,
		tracesSampleRate: mobileEnv.sentryEnvironment === "production" ? 0.1 : 1,
	});
	initialized = true;
}

export function withCrashReporting<TProps>(
	Component: ComponentType<TProps>,
): ComponentType<TProps> {
	// Gate on the configured DSN, not the mutable `initialized` flag — otherwise the
	// wrap silently no-ops (no error boundary / perf wrapping) if module eval order
	// ever changes. With no DSN, Sentry is inert and we skip the wrapper entirely.
	return mobileEnv.sentryDsn
		? (Sentry.wrap(Component as ComponentType<Record<string, unknown>>) as ComponentType<TProps>)
		: Component;
}
