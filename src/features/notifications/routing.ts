import type { NotificationTarget } from "@unison/contracts";
import { type Href, router } from "expo-router";

type RouteMode = "push" | "replace";

function hrefForNotificationTarget(target: NotificationTarget): Href {
	if (target.kind === "reminder") {
		return { params: { reminderId: target.reminderId }, pathname: "/reminders/[reminderId]" };
	}

	// Artifacts and sessions both land on the session view — the session is the
	// canonical object (decisions.md MD-8).
	return { params: { sessionId: target.sessionId }, pathname: "/sessions/[sessionId]" };
}

export function routeNotificationTarget(target: NotificationTarget, mode: RouteMode = "push") {
	const href = hrefForNotificationTarget(target);

	if (mode === "replace") {
		router.replace(href);
		return;
	}

	router.push(href);
}
