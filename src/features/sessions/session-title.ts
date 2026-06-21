import type { Session } from "@unison/contracts";
import { useEffect, useState } from "react";

// Admission stamps metadata.titleGeneration = { status: "pending" } on the
// first user turn when a generated title is on the way; the fast-lane title
// job resolves it (generated/literal/skipped) within ~a second and the new
// thread.updated event clears the skeleton. The timeout is the escape hatch:
// if the worker is down, fall back to the temporary title instead of
// stranding a pulsing bar.
const PENDING_TITLE_TIMEOUT_MS = 10_000;

export function sessionTitlePending(session: Session | null): boolean {
	const titleGeneration = session?.metadata.titleGeneration;

	if (!titleGeneration || typeof titleGeneration !== "object" || Array.isArray(titleGeneration)) {
		return false;
	}

	return (titleGeneration as Record<string, unknown>).status === "pending";
}

/** True while the session title should render as a skeleton. */
export function useSessionTitlePending(session: Session | null): boolean {
	const pending = sessionTitlePending(session);
	// updatedAt is when admission stamped the marker — the timeout anchors there.
	const expiresAt = pending && session ? new Date(session.updatedAt).getTime() : null;
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		if (expiresAt === null) {
			return;
		}

		const remaining = expiresAt + PENDING_TITLE_TIMEOUT_MS - now;

		if (remaining <= 0) {
			return;
		}

		const timer = setTimeout(() => setNow(Date.now()), remaining + 50);

		return () => clearTimeout(timer);
	}, [expiresAt, now]);

	return pending && expiresAt !== null && now < expiresAt + PENDING_TITLE_TIMEOUT_MS;
}
