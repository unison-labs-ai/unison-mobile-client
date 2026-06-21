import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { focusManager, onlineManager, type Query, QueryClient } from "@tanstack/react-query";
import * as Network from "expo-network";
import { AppState, type AppStateStatus, Platform } from "react-native";

import { queryCacheStorage } from "./query-storage";

const ONE_MINUTE = 60_000;
const ONE_DAY = 24 * 60 * ONE_MINUTE;

/**
 * `staleTime` for resources kept fresh exclusively by the SSE event stream
 * (home, threads, captures, pending approvals). Their freshness comes from the
 * stream's explicit `invalidateQueries`, never from the clock — so marking them
 * never-stale suppresses the redundant refetch-on-focus / refetch-on-mount wave
 * that otherwise fires on every app-foreground and screen re-entry. Resources
 * with no event coverage (connections, tool catalog) keep a finite staleTime.
 */
export const STREAM_STALE_TIME = Number.POSITIVE_INFINITY;

/**
 * The shared query cache.
 *
 * The 30s default `staleTime` covers resources that are *not* event-backed: a
 * re-entry within 30s reads straight from cache (no refetch, no spinner). Event-
 * backed resources opt into {@link STREAM_STALE_TIME} at their call-sites. `gcTime`
 * is long so the disk persister always has data to restore on a cold start.
 */
export const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			gcTime: ONE_DAY,
			refetchOnReconnect: true,
			retry: 2,
			staleTime: 30_000,
		},
	},
});

/**
 * Disk persistence: dehydrate the cache to device storage so a cold start paints
 * the last session's Home/Activity/lists instantly, then revalidates in the
 * background — instead of the empty-cache spinner cascade.
 *
 * Backed by {@link queryCacheStorage} (a single document-directory file on native,
 * localStorage on web) — no new native module and no dev-client rebuild. The backend
 * is intentionally swappable: point it at MMKV if write throughput ever matters.
 */
const persister = createAsyncStoragePersister({
	key: "unison.react-query-cache",
	storage: queryCacheStorage,
	throttleTime: 1000,
});

// Only the small list queries that paint the first screens are worth persisting;
// the cold-start hydrate is a synchronous read + JSON.parse on the JS thread, so
// keeping the blob small keeps time-to-first-paint down. A few detail/section
// reads are allowed because they are revisited top-level mobile surfaces
// (automation detail + Home sections); large session transcript/event queries stay
// memory-only.
const PERSISTED_ROOTS = new Set([
	"home",
	"threads",
	"captures",
	"approvals",
	"connections",
	"automations",
	"privacy-settings",
]);

function shouldPersistQuery(query: Query): boolean {
	if (query.state.status !== "success") {
		return false;
	}

	const [root, sub] = query.queryKey;

	if (root === "threads" && (sub === "messages" || sub === "events")) {
		return false;
	}

	return typeof root === "string" && PERSISTED_ROOTS.has(root);
}

export const persistOptions = {
	buster: "v2", // drops old oversized persisted snapshots from the pre-slim-cache policy
	dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
	maxAge: ONE_DAY,
	persister,
};

// "Window focus" has no meaning in React Native — bridge it to AppState so the
// cache revalidates when the app returns to the foreground. Wired once at module
// load (this module is imported a single time, by the root layout's provider).
focusManager.setEventListener((handleFocus) => {
	const subscription = AppState.addEventListener("change", (status: AppStateStatus) => {
		if (Platform.OS !== "web") {
			handleFocus(status === "active");
		}
	});

	return () => subscription.remove();
});

// Bridge real connectivity to `onlineManager`. TanStack's default online check uses
// `navigator.onLine`, which is unreliable in React Native — so `refetchOnReconnect`
// (and resuming paused mutations) effectively never fired for queries the SSE stream
// doesn't cover. expo-network ships a web implementation too, so this is safe in the
// web export.
onlineManager.setEventListener((setOnline) => {
	const subscription = Network.addNetworkStateListener((state) => {
		setOnline(Boolean(state.isConnected));
	});

	return () => subscription.remove();
});
