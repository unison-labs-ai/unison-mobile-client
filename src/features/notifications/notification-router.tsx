import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect } from "react";

import { openNotification } from "../../lib/api";
import { useAuth } from "../auth/auth-context";
import { type PushTarget, pushTargetFromData } from "./push";
import { routeNotificationTarget } from "./routing";

// Identifiers handled this app session. `useLastNotificationResponse` keeps
// returning the launching response, so we route each tapped push exactly once
// (covers cold start, background, and foreground taps via SPEC §7.8).
const handledResponses = new Set<string>();

async function routePushTarget(target: PushTarget, token: string): Promise<void> {
	try {
		const opened = await openNotification({ notificationId: target.notificationId, token });
		routeNotificationTarget(opened.target);
		return;
	} catch {
		// Fall back to the notification detail route below.
	}

	router.push(`/notifications/${target.notificationId}`);
}

// Mounted inside the authenticated (app) layout. Renders nothing; its only job is
// to forward a tapped push notification into the right in-app surface.
export function NotificationRouter(): null {
	const { session } = useAuth();
	const response = Notifications.useLastNotificationResponse();

	useEffect(() => {
		if (!response || !session) {
			return;
		}

		const identifier = response.notification.request.identifier;

		if (handledResponses.has(identifier)) {
			return;
		}

		const target = pushTargetFromData(response.notification.request.content.data);

		if (!target) {
			return;
		}

		handledResponses.add(identifier);
		void routePushTarget(target, session.access_token);
	}, [response, session]);

	return null;
}
