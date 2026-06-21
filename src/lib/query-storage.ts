import { Directory, File, Paths } from "expo-file-system";
import { Platform } from "react-native";

/**
 * Single-file key/value store for the dehydrated React Query cache.
 *
 * One plain file per key under the app's document directory — a single fast read
 * on cold start and a single write per persist, rather than SecureStore's chunked
 * keychain round-trips (a 50KB cache would be ~30 keychain items). This is cached
 * app data, not a secret, so the document directory is the right home for it.
 *
 * Methods are synchronous (the modern expo-file-system File API); the async-storage
 * persister accepts a sync storage just as happily as an async one. On web there is
 * no file system, so it falls back to localStorage.
 */

const CACHE_DIR = "query-cache";

function cacheDirectory(): Directory {
	return new Directory(Paths.document, CACHE_DIR);
}

function cacheFile(key: string): File {
	// Keys are library-controlled (one fixed key today); keep the filename safe.
	const safeName = key.replace(/[^a-zA-Z0-9._-]/g, "_");

	return new File(cacheDirectory(), `${safeName}.json`);
}

export const queryCacheStorage = {
	getItem(key: string): string | null {
		if (Platform.OS === "web") {
			return typeof window === "undefined" ? null : window.localStorage.getItem(key);
		}

		try {
			const file = cacheFile(key);

			return file.exists ? file.textSync() : null;
		} catch {
			return null;
		}
	},

	removeItem(key: string): void {
		if (Platform.OS === "web") {
			if (typeof window !== "undefined") {
				window.localStorage.removeItem(key);
			}

			return;
		}

		try {
			const file = cacheFile(key);

			if (file.exists) {
				file.delete();
			}
		} catch {
			// Best-effort: a failed cache delete must never break the app.
		}
	},

	setItem(key: string, value: string): void {
		if (Platform.OS === "web") {
			if (typeof window !== "undefined") {
				window.localStorage.setItem(key, value);
			}

			return;
		}

		try {
			cacheDirectory().create({ idempotent: true, intermediates: true });
			cacheFile(key).write(value);
		} catch {
			// Best-effort: a failed cache write just means a colder next start.
		}
	},
};
