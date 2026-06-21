import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

// Foreground display behavior for received pushes. Called once at app start so a
// push that arrives while the app is open still surfaces a banner/list entry.
let configured = false;

export function configureNotificationHandler(): void {
	if (configured || Platform.OS === "web") {
		return;
	}

	configured = true;
	Notifications.setNotificationHandler({
		handleNotification: async () => ({
			shouldPlaySound: true,
			shouldSetBadge: false,
			shouldShowBanner: true,
			shouldShowList: true,
		}),
	});
}

// Push payloads only carry the notification id. The app opens that notification
// with the API, records the opened event, and routes by the returned target.
export type PushTarget = { kind: "notification"; notificationId: string };

export function pushTargetFromData(data: unknown): PushTarget | null {
	if (typeof data !== "object" || data === null) {
		return null;
	}

	const record = data as Record<string, unknown>;
	const notificationId =
		typeof record.notificationId === "string" ? record.notificationId.trim() : "";

	if (notificationId) {
		return { kind: "notification", notificationId };
	}

	return null;
}
