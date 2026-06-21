import type { HomeFeedItem } from "@unison/contracts";
import { router } from "expo-router";
import { useState } from "react";

import { openNotification } from "../../lib/api";
import { queryClient } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import { useAuth } from "../auth/auth-context";
import { routeNotificationTarget } from "../notifications/routing";

// Opening a home feed item, shared by the Home sections and the pushed section
// list screens: reminders and sessions are plain pushes; notifications round-trip
// through the API (mark opened, resolve the routable target).
export function useOpenHomeItem(options: { onBeforeNavigate?(): void } = {}) {
	const { session } = useAuth();
	const [openingId, setOpeningId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	async function openItem(item: HomeFeedItem) {
		if (item.target.kind === "reminder") {
			options.onBeforeNavigate?.();
			router.push(`/reminders/${item.target.reminderId}`);
			return;
		}

		if (item.target.kind === "session") {
			options.onBeforeNavigate?.();
			router.push(`/sessions/${item.target.sessionId}`);
			return;
		}

		if (!session || openingId) {
			return;
		}

		setOpeningId(item.id);
		setError(null);

		try {
			const response = await openNotification({
				notificationId: item.target.notificationId,
				token: session.access_token,
			});

			void queryClient.invalidateQueries({ queryKey: queryKeys.home });
			options.onBeforeNavigate?.();
			routeNotificationTarget(response.target);
		} catch (caught) {
			setError(caught instanceof Error ? caught.message : String(caught));
		} finally {
			setOpeningId(null);
		}
	}

	return { error, openItem, openingId };
}
