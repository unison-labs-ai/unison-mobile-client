import type { Capture, CaptureIntent, Session } from "@unison/contracts";
import { useCallback, useMemo } from "react";

import { listApprovals, listCaptures, listThreads } from "../../lib/api";
import { useApiQuery } from "../../lib/query";
import { STREAM_STALE_TIME } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import { useLiveSessions } from "../events/use-live-sessions";

export type SessionsOverview = {
	error: string | null;
	intentBySessionId: Map<string, CaptureIntent>;
	captureBySessionId: Map<string, Capture>;
	live: ReadonlySet<string>;
	loading: boolean;
	needsReview: Set<string>;
	refresh(): Promise<void>;
	sessions: Session[];
};

// One read-model for every surface that lists sessions (Home's Recent activity,
// the Activity screen): the unified thread list, the live-turn set, pending
// approvals (→ "Needs review"), and capture intent joined per capture session.
export function useSessionsOverview(): SessionsOverview {
	const live = useLiveSessions();

	const threads = useApiQuery(
		queryKeys.threads,
		useCallback(async (token: string) => listThreads(token), []),
		{ staleTime: STREAM_STALE_TIME },
	);
	const captures = useApiQuery(
		queryKeys.captures,
		useCallback(async (token: string) => listCaptures(token), []),
		{ staleTime: STREAM_STALE_TIME },
	);
	const approvals = useApiQuery(
		queryKeys.approvalsPending,
		useCallback(async (token: string) => listApprovals({ status: "pending", token }), []),
		{ staleTime: STREAM_STALE_TIME },
	);

	const sessions = useMemo(
		() =>
			(threads.data?.threads ?? [])
				.filter((session) => session.status !== "deleted")
				.sort((left, right) => {
					const leftAt = left.lastMessageAt ?? left.createdAt;
					const rightAt = right.lastMessageAt ?? right.createdAt;

					return rightAt.localeCompare(leftAt);
				}),
		[threads.data],
	);

	const { captureBySessionId, intentBySessionId } = useMemo(() => {
		const captureById = new Map<string, Capture>();

		for (const capture of captures.data ?? []) {
			captureById.set(capture.id, capture);
		}

		const intents = new Map<string, CaptureIntent>();
		const bySession = new Map<string, Capture>();

		for (const session of sessions) {
			if (!session.captureId) {
				continue;
			}

			const capture = captureById.get(session.captureId);

			if (!capture) {
				continue;
			}

			bySession.set(session.id, capture);

			if (capture.intent && capture.intent !== "unknown") {
				intents.set(session.id, capture.intent);
			}
		}

		return { captureBySessionId: bySession, intentBySessionId: intents };
	}, [sessions, captures.data]);

	const needsReview = useMemo(() => {
		const review = new Set<string>();

		for (const approval of approvals.data ?? []) {
			review.add(approval.sessionId);
		}

		return review;
	}, [approvals.data]);

	const refresh = useCallback(async () => {
		await Promise.all([threads.refresh(), captures.refresh(), approvals.refresh()]);
	}, [approvals.refresh, captures.refresh, threads.refresh]);

	return {
		captureBySessionId,
		error: threads.error,
		intentBySessionId,
		live,
		loading: threads.loading && !threads.data,
		needsReview,
		refresh,
		sessions,
	};
}
