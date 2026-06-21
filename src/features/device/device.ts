import type { DeviceRegistrationRequest, DeviceUpdateRequest } from "@unison/contracts";
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { appStorage } from "../../lib/storage";

const installIdKey = "unison.deviceInstallId";

type DeviceMetadata = {
	notificationStatus?: string;
	projectId?: string | null;
	runningOnDevice: boolean;
};

export type DeviceRegistrationDraft = DeviceRegistrationRequest & {
	metadata: DeviceMetadata;
};

export type DeviceUpdateDraft = DeviceUpdateRequest & {
	metadata: DeviceMetadata;
};

async function createInstallId(): Promise<string> {
	if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
		return crypto.randomUUID();
	}

	return Crypto.randomUUID();
}

export async function getDeviceInstallId(): Promise<string> {
	const existing = await appStorage.getItem(installIdKey);

	if (existing) {
		return existing;
	}

	const created = await createInstallId();
	await appStorage.setItem(installIdKey, created);

	return created;
}

function expoProjectId(): string | null {
	return (
		Constants.easConfig?.projectId ??
		(Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId ??
		null
	);
}

// Resolve the current push token + permission status. When `request` is true we
// prompt for permission if it is undetermined (used on first registration). When
// false we only read the current state (used when re-syncing after the user may
// have changed the OS setting), so we never re-prompt.
async function resolvePushState(options: { request: boolean }): Promise<{
	projectId: string | null;
	status: string;
	token: string | null;
}> {
	if (Platform.OS === "web" || !Device.isDevice) {
		return {
			projectId: expoProjectId(),
			status: Platform.OS === "web" ? "web-preview" : "simulator",
			token: null,
		};
	}

	const current = await Notifications.getPermissionsAsync();
	const permission =
		current.status === "granted" || !options.request
			? current
			: await Notifications.requestPermissionsAsync();
	const projectId = expoProjectId();

	if (permission.status !== "granted" || !projectId) {
		return {
			projectId,
			status: projectId ? permission.status : "missing-project-id",
			token: null,
		};
	}

	const token = await Notifications.getExpoPushTokenAsync({ projectId });

	return {
		projectId,
		status: permission.status,
		token: token.data,
	};
}

export async function buildDeviceRegistration(): Promise<DeviceRegistrationDraft | null> {
	if (Platform.OS !== "ios" && Platform.OS !== "android") {
		return null;
	}

	const push = await resolvePushState({ request: true });

	return {
		appVersion: Constants.expoConfig?.version ?? "0.0.0",
		deviceInstallId: await getDeviceInstallId(),
		deviceName: Device.deviceName ?? null,
		metadata: {
			notificationStatus: push.status,
			projectId: push.projectId,
			runningOnDevice: Device.isDevice,
		},
		osVersion: Device.osVersion ?? null,
		platform: Platform.OS,
		pushToken: push.token,
		pushTokenProvider: push.token ? "expo" : null,
	};
}

// Read-only snapshot of the device's push state for permission re-sync. Never
// prompts; reflects whatever the user currently has set in OS settings.
export async function buildDeviceUpdate(): Promise<DeviceUpdateDraft | null> {
	if (Platform.OS !== "ios" && Platform.OS !== "android") {
		return null;
	}

	const push = await resolvePushState({ request: false });

	return {
		appVersion: Constants.expoConfig?.version ?? "0.0.0",
		metadata: {
			notificationStatus: push.status,
			projectId: push.projectId,
			runningOnDevice: Device.isDevice,
		},
		osVersion: Device.osVersion ?? null,
		pushToken: push.token,
		pushTokenProvider: push.token ? "expo" : null,
	};
}
