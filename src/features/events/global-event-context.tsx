import type { AppEvent } from "@unison/contracts";
import {
	createContext,
	type PropsWithChildren,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import { streamAppEvents } from "../../lib/api";
import { queryClient } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import { useAuth } from "../auth/auth-context";

type GlobalEventStatus = "idle" | "connecting" | "connected" | "reconnecting";

type GlobalEventContextValue = {
	events: AppEvent[];
	lastSeq: number;
	status: GlobalEventStatus;
};

const MAX_EVENTS = 500;
const HEARTBEAT_TIMEOUT_MS = 15_000;

// Three contexts, split by churn rate so a consumer only re-renders when the slice
// it actually reads changes:
//   • GlobalEventContext   — the raw event tail; changes on every event (per token
//     during a turn). Only the active chat screen consumes it.
//   • ConnectionStatusContext — the connection status; changes rarely (connect /
//     reconnect). The background capture/audio hooks read this.
//   • LiveSessionsContext  — the set of mid-turn session ids; changes only when a
//     turn admits/settles. Drives the live shimmer on session rows.
const GlobalEventContext = createContext<GlobalEventContextValue | null>(null);
const ConnectionStatusContext = createContext<GlobalEventStatus | null>(null);
const LiveSessionsContext = createContext<ReadonlySet<string> | null>(null);

// Events that mean a session's turn is running / has settled. All are appended with
// aggregateType "thread" and aggregateId = the session id (packages/persistence
// agent-turn-admission + store/sessions fan-out).
const LIVE_EVENTS = new Set<AppEvent["type"]>(["turn.admitted", "run.started"]);
const SETTLED_EVENTS = new Set<AppEvent["type"]>(["run.completed", "run.failed"]);

function sessionIdFor(event: AppEvent): string | null {
	if (event.aggregateType === "thread") {
		return event.aggregateId;
	}

	const payload = event.payload as { sessionId?: unknown; threadId?: unknown };

	if (typeof payload.threadId === "string") {
		return payload.threadId;
	}

	if (typeof payload.sessionId === "string") {
		return payload.sessionId;
	}

	return null;
}

// Fold one event into the live-session set, returning a NEW set only when membership
// actually changes. Keeping the reference stable across the token-rate stream is what
// stops every session row from re-rendering on every streamed token.
function applyLiveEvent(current: ReadonlySet<string>, event: AppEvent): ReadonlySet<string> {
	const sessionId = sessionIdFor(event);

	if (!sessionId) {
		return current;
	}

	if (LIVE_EVENTS.has(event.type) && !current.has(sessionId)) {
		const next = new Set(current);
		next.add(sessionId);

		return next;
	}

	if (SETTLED_EVENTS.has(event.type) && current.has(sessionId)) {
		const next = new Set(current);
		next.delete(sessionId);

		return next;
	}

	return current;
}

// Events that change what Home shows.
function homeRelevantEvent(event: AppEvent): boolean {
	if (
		event.type === "notification.updated" ||
		event.type === "reminder.updated" ||
		event.type === "thread.created" ||
		event.type === "thread.updated" ||
		event.type === "run.completed" ||
		event.type === "run.failed" ||
		event.type === "artifact.created"
	) {
		return true;
	}

	if (event.type !== "tool.completed") {
		return false;
	}

	const toolName = event.payload.toolName;

	return (
		toolName === "notification.create" ||
		toolName === "notification.dismiss" ||
		toolName === "notification.snooze" ||
		toolName === "reminder.create" ||
		toolName === "reminder.update" ||
		toolName === "reminder.complete"
	);
}

// Events that change what the session list (Home Recent activity + Activity) shows.
function sessionsRelevantEvent(event: AppEvent): boolean {
	return (
		event.type === "thread.created" ||
		event.type === "thread.updated" ||
		event.type === "turn.admitted" ||
		event.type === "run.started" ||
		event.type === "run.completed" ||
		event.type === "run.failed"
	);
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		const timer = setTimeout(resolve, ms);

		signal.addEventListener(
			"abort",
			() => {
				clearTimeout(timer);
				resolve();
			},
			{ once: true },
		);
	});
}

export function GlobalEventProvider({ children }: PropsWithChildren) {
	const { session } = useAuth();
	const [events, setEvents] = useState<AppEvent[]>([]);
	const [lastSeq, setLastSeq] = useState(0);
	const [status, setStatus] = useState<GlobalEventStatus>("idle");
	const [liveSessions, setLiveSessions] = useState<ReadonlySet<string>>(() => new Set());
	const lastSeqRef = useRef(0);
	const syncedSeqRef = useRef(0);

	useEffect(() => {
		lastSeqRef.current = lastSeq;
	}, [lastSeq]);

	useEffect(() => {
		if (!session) {
			lastSeqRef.current = 0;
			syncedSeqRef.current = 0;
			setEvents([]);
			setLastSeq(0);
			setStatus("idle");
			setLiveSessions(new Set());

			return;
		}

		let cancelled = false;
		let streamAbort: AbortController | null = null;
		const lifecycleAbort = new AbortController();
		const accessToken = session.access_token;

		async function connectLoop() {
			let retryMs = 500;

			while (!cancelled && !lifecycleAbort.signal.aborted) {
				streamAbort = new AbortController();
				let watchdog: ReturnType<typeof setTimeout> | null = null;
				const resetWatchdog = () => {
					if (watchdog) {
						clearTimeout(watchdog);
					}

					watchdog = setTimeout(() => {
						streamAbort?.abort();
					}, HEARTBEAT_TIMEOUT_MS);
				};

				try {
					setStatus(lastSeqRef.current > 0 ? "reconnecting" : "connecting");
					resetWatchdog();
					await streamAppEvents({
						after: lastSeqRef.current,
						onActivity: resetWatchdog,
						onEvent(event) {
							if (event.seq <= lastSeqRef.current) {
								return;
							}

							// The stream emits strictly in `seq` order and the guard above
							// dedups, so a plain append + cap is correct — no sort/filter
							// (the old O(n log n)-per-event work that ran on every token).
							lastSeqRef.current = event.seq;
							setLastSeq(event.seq);
							setStatus("connected");
							setEvents((current) => {
								const next = [...current, event];

								return next.length > MAX_EVENTS ? next.slice(-MAX_EVENTS) : next;
							});
							setLiveSessions((current) => applyLiveEvent(current, event));
						},
						signal: streamAbort.signal,
						token: accessToken,
					});
					retryMs = 500;
				} catch {
					if (!cancelled && !lifecycleAbort.signal.aborted) {
						setStatus("reconnecting");
					}
				} finally {
					if (watchdog) {
						clearTimeout(watchdog);
					}
				}

				if (!cancelled && !lifecycleAbort.signal.aborted) {
					await sleep(retryMs, lifecycleAbort.signal);
					retryMs = Math.min(retryMs * 2, 5000);
				}
			}
		}

		void connectLoop();

		return () => {
			cancelled = true;
			lifecycleAbort.abort();
			streamAbort?.abort();
		};
	}, [session]);

	// The single event→cache bridge. Was duplicated across HomeScreen and
	// useSessionsOverview (each scanning the whole tail and firing its own
	// invalidations), so one settled turn triggered up to four refetches and
	// re-rendered both screens on every token. Centralised here: process only the
	// events newer than the last sync and invalidate each affected key at most once
	// per commit. Runs for the rare relevant events, not per streamed token.
	useEffect(() => {
		if (lastSeq <= syncedSeqRef.current) {
			return;
		}

		const fresh = events.filter((event) => event.seq > syncedSeqRef.current);
		syncedSeqRef.current = lastSeq;

		if (fresh.some(homeRelevantEvent)) {
			void queryClient.invalidateQueries({ queryKey: queryKeys.home });
		}

		if (fresh.some(sessionsRelevantEvent)) {
			void queryClient.invalidateQueries({ queryKey: queryKeys.threads });
			void queryClient.invalidateQueries({ queryKey: queryKeys.captures });
			void queryClient.invalidateQueries({ queryKey: queryKeys.approvalsPending });
		}
	}, [events, lastSeq]);

	const value = useMemo(
		() => ({
			events,
			lastSeq,
			status,
		}),
		[events, lastSeq, status],
	);

	return (
		<GlobalEventContext.Provider value={value}>
			<ConnectionStatusContext.Provider value={status}>
				<LiveSessionsContext.Provider value={liveSessions}>{children}</LiveSessionsContext.Provider>
			</ConnectionStatusContext.Provider>
		</GlobalEventContext.Provider>
	);
}

export function useGlobalEvents(): GlobalEventContextValue {
	const context = useContext(GlobalEventContext);

	if (!context) {
		throw new Error("useGlobalEvents must be used inside GlobalEventProvider.");
	}

	return context;
}

// Connection status only — does not re-render on the per-token event churn.
export function useConnectionStatus(): GlobalEventStatus {
	const status = useContext(ConnectionStatusContext);

	if (status === null) {
		throw new Error("useConnectionStatus must be used inside GlobalEventProvider.");
	}

	return status;
}

// The set of session ids that are mid-turn right now. Maintained incrementally in
// the provider; the reference only changes when membership changes, so consumers
// (session rows, the capture card) don't re-render on every streamed token.
export function useLiveSessions(): ReadonlySet<string> {
	const live = useContext(LiveSessionsContext);

	if (live === null) {
		throw new Error("useLiveSessions must be used inside GlobalEventProvider.");
	}

	return live;
}
