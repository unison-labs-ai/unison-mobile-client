import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export type KeyValueStorage = {
	getItem(key: string): Promise<string | null>;
	removeItem(key: string): Promise<void>;
	setItem(key: string, value: string): Promise<void>;
};

// expo-secure-store rejects/warns on values larger than 2048 bytes, but a
// Supabase session (access token + refresh token + user object) routinely
// exceeds that. Persisting it in a single key silently drops the session and
// signs the user out on restart. We chunk large values across multiple keys
// and keep a tiny manifest in the base key so reads can reassemble them.
const CHUNK_SIZE = 1800;
const CHUNK_MANIFEST_PREFIX = "unison.chunked.v1:";

function webStorage(): Storage | null {
	if (Platform.OS !== "web" || typeof window === "undefined") {
		return null;
	}

	return window.localStorage;
}

function chunkKey(key: string, index: number): string {
	return `${key}.part.${index}`;
}

function chunkCountFromManifest(value: string): number | null {
	if (!value.startsWith(CHUNK_MANIFEST_PREFIX)) {
		return null;
	}

	const count = Number.parseInt(value.slice(CHUNK_MANIFEST_PREFIX.length), 10);

	return Number.isInteger(count) && count >= 0 ? count : null;
}

async function clearNativeChunks(key: string): Promise<void> {
	const head = await SecureStore.getItemAsync(key);
	const count = head ? chunkCountFromManifest(head) : null;

	if (count === null) {
		return;
	}

	for (let index = 0; index < count; index += 1) {
		await SecureStore.deleteItemAsync(chunkKey(key, index));
	}
}

async function nativeGetItem(key: string): Promise<string | null> {
	const head = await SecureStore.getItemAsync(key);

	if (head === null) {
		return null;
	}

	const count = chunkCountFromManifest(head);

	if (count === null) {
		// Legacy/small value stored directly in the base key.
		return head;
	}

	const parts: string[] = [];

	for (let index = 0; index < count; index += 1) {
		const part = await SecureStore.getItemAsync(chunkKey(key, index));

		if (part === null) {
			// Incomplete write; treat the whole value as missing.
			return null;
		}

		parts.push(part);
	}

	return parts.join("");
}

async function nativeSetItem(key: string, value: string): Promise<void> {
	await clearNativeChunks(key);

	if (value.length <= CHUNK_SIZE) {
		await SecureStore.setItemAsync(key, value);
		return;
	}

	const count = Math.ceil(value.length / CHUNK_SIZE);

	for (let index = 0; index < count; index += 1) {
		await SecureStore.setItemAsync(
			chunkKey(key, index),
			value.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE),
		);
	}

	await SecureStore.setItemAsync(key, `${CHUNK_MANIFEST_PREFIX}${count}`);
}

async function nativeRemoveItem(key: string): Promise<void> {
	await clearNativeChunks(key);
	await SecureStore.deleteItemAsync(key);
}

export const appStorage: KeyValueStorage = {
	async getItem(key) {
		const localStorage = webStorage();

		if (localStorage) {
			return localStorage.getItem(key);
		}

		return nativeGetItem(key);
	},

	async removeItem(key) {
		const localStorage = webStorage();

		if (localStorage) {
			localStorage.removeItem(key);
			return;
		}

		await nativeRemoveItem(key);
	},

	async setItem(key, value) {
		const localStorage = webStorage();

		if (localStorage) {
			localStorage.setItem(key, value);
			return;
		}

		await nativeSetItem(key, value);
	},
};
