import { groupParts, toolRowLabel } from "@unison/client-core";
import type {
	AgentToolApprovalDecisionRequest,
	AppEvent,
	AttachmentCreate,
	ChatPermissionMode,
	Session,
	ThreadMessage,
	ThreadMessageCreateRequest,
	ThreadMessageListResponse,
	ThreadMessageSendResponse,
} from "@unison/contracts";
import { DEFAULT_CHAT_COMPOSER_MODE, sessionSchema, threadMessageSchema } from "@unison/contracts";
import * as Crypto from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	ActivityIndicator,
	KeyboardAvoidingView,
	Platform,
	ScrollView,
	StyleSheet,
	Text,
	View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import {
	admitThreadMessage,
	decideApproval,
	listApprovals,
	listAutomations,
	listThreadEvents,
	listThreadMessages,
	MobileApiError,
	sendThreadMessage,
	stopThreadGeneration,
	updateAgentAccountPolicy,
	updateThreadPermissionMode,
} from "../../lib/api";
import { useApiQuery } from "../../lib/query";
import { queryClient } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import type { AttachmentChoice } from "../../ui/attachment-sheet";
import { Composer } from "../../ui/composer";
import type { SlashAutomation } from "../../ui/composer-slash-menu";
import { headerBarPaddingTop } from "../../ui/header-layout";
import { IconButton } from "../../ui/icon-button";
import { colors, radii, spacing } from "../../ui/theme";
import { type } from "../../ui/typography";
import { useAuth } from "../auth/auth-context";
import { useDictation } from "../capture/use-dictation";
import { useGlobalEvents } from "../events/global-event-context";
import { ApprovalCard } from "../home/components/approval-card";
import {
	type ChatAttachmentDraft,
	createLocalAttachmentId,
	deleteStorageObject,
	MAX_CHAT_IMAGES,
	normalizeImage,
	pickImages,
	uploadedAttachmentCreate,
	uploadToStorage,
} from "./attachments";
import {
	buildChatTurns,
	buildRuntimeFromHistory,
	type ChatTurn,
	capturePromptFromMessage,
	isTriggerMessage,
	mergeThreadMessages,
	sortThreadMessages,
} from "./chat-turns";
import { ActivitySummaryLine } from "./components/activity-summary-line";
import { AssistantMarkdown } from "./components/assistant-markdown";
import { AttachmentStrip } from "./components/attachment-strip";
import { MessageBubble } from "./components/message-bubble";
import { PresentOptionsCard } from "./components/present-options-card";
import { SuggestionChips } from "./components/suggestion-chips";
import { TitleSkeleton } from "./components/title-skeleton";
import { ToolGroup } from "./components/tool-group";
import { TriggerReferenceCard } from "./components/trigger-reference-card";
import { recoverComposerAfterFailedSend } from "./composer-send-state";
import { ArtifactChip, isEmailModuleTool } from "./modules/artifact-chip";
import { AutomationModuleSheet } from "./modules/automation-module-sheet";
import { CaptureTranscriptSheet } from "./modules/capture-transcript-sheet";
import { DocumentSheet } from "./modules/document-sheet";
import { EmailModuleSheet } from "./modules/email-module-sheet";
import { RecordingChip } from "./modules/recording-chip";
import { type SessionArtifactEntry, sessionArtifactsFromTurns } from "./modules/session-artifacts";
import { SessionArtifactsSheet } from "./modules/session-artifacts-sheet";
import {
	type AssistantPart,
	applyTurnEvent,
	emptyTurnRuntime,
	isVisibleTextStreaming,
	type TurnEvent,
	type TurnRuntime,
} from "./parts";
import { useSessionTitlePending } from "./session-title";

// The draft segment: /sessions/new opens the sheet empty; the first send
// admits the thread and the URL is patched in place — never a route swap.
const NEW_SESSION_SEGMENT = "new";
const MAX_QUEUED_MESSAGES = 5;
const THREAD_BUSY_RETRY_MS = 2500;

type QueuedLocalMessage = {
	attachments: ChatAttachmentDraft[];
	error?: string | null;
	id: string;
	request: ThreadMessageCreateRequest;
};

const SUGGESTIONS = [
	"Who have I promised to follow up with?",
	"What needs my attention today?",
	"Summarize my meetings this week",
	"Create an automation that …",
];

function runningToolLabel(parts: AssistantPart[]): string | undefined {
	for (let index = parts.length - 1; index >= 0; index -= 1) {
		const part = parts[index];

		if (
			part.kind === "tool" &&
			(part.tool.status === "running" || part.tool.status === "pending")
		) {
			return toolRowLabel(part.tool.tool);
		}
	}

	return undefined;
}

type ChatTurnViewProps = {
	turn: ChatTurn;
	onOpenArtifact: (id: string) => void;
	onOpenCapture: (id: string) => void;
	onSelectOption: (label: string) => void;
};

// Shallow array equality by element reference. Settled turns keep stable
// `parts`/`looseMessages` references (the runtime entry is only replaced for the
// turn receiving an event), so this is what lets a streamed token re-render only
// the active turn instead of every prior turn in the transcript.
function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
	if (a === b) {
		return true;
	}

	if (a.length !== b.length) {
		return false;
	}

	for (let index = 0; index < a.length; index += 1) {
		if (a[index] !== b[index]) {
			return false;
		}
	}

	return true;
}

function turnPropsEqual(previous: ChatTurnViewProps, next: ChatTurnViewProps): boolean {
	const a = previous.turn;
	const b = next.turn;

	return (
		previous.onOpenArtifact === next.onOpenArtifact &&
		previous.onOpenCapture === next.onOpenCapture &&
		previous.onSelectOption === next.onSelectOption &&
		a.id === b.id &&
		a.userMessage === b.userMessage &&
		a.activity === b.activity &&
		a.visibleTextStreaming === b.visibleTextStreaming &&
		sameItems(a.parts, b.parts) &&
		sameItems(a.looseMessages, b.looseMessages)
	);
}

// One chat turn, memoised on the turn's stable sub-references (above). The React
// Compiler can't isolate this on its own: the per-turn work — re-rendering the
// bubbles/tool group and re-running groupParts/runningToolLabel — lived inside a
// `.map(turn => <JSX/>)` callback, which has no component boundary to memoise. As
// a real component, settled turns skip both the render and the derivations when a
// token streams into the active turn.
const ChatTurnView = memo(function ChatTurnView({
	onOpenArtifact,
	onOpenCapture,
	onSelectOption,
	turn,
}: ChatTurnViewProps) {
	const userMessage = turn.userMessage;
	// Meeting/note captures open with a humanized prompt and the recording
	// attached as a chip above it; request/unknown have no chip — their
	// transcript is the user message itself, rendered as a plain bubble.
	const capturePrompt = userMessage ? capturePromptFromMessage(userMessage) : null;
	// Fold consecutive tool calls into one collapsible group; email-draft
	// module tools flush out as their own artifact chip. The activity
	// line only shows when the turn doesn't end on a live tool group
	// (whose header carries the streaming state).
	const blocks = groupParts(turn.parts, {
		isStandalone: (part) =>
			part.kind === "tool" &&
			(isEmailModuleTool(part.tool.tool) || part.tool.tool === "present_options"),
	});
	const lastIsToolGroup = blocks[blocks.length - 1]?.kind === "tools";

	return (
		<View style={styles.turn}>
			{userMessage ? (
				capturePrompt ? (
					<>
						<View style={styles.recordingChipRow}>
							<RecordingChip
								captureId={capturePrompt.captureId}
								intent={capturePrompt.intent}
								onOpen={onOpenCapture}
								title={capturePrompt.title}
							/>
						</View>
						<MessageBubble author="user" text={userMessage.content} />
					</>
				) : isTriggerMessage(userMessage) ? (
					<TriggerReferenceCard message={userMessage} />
				) : (
					<MessageBubble
						attachments={userMessage.attachments}
						author="user"
						text={userMessage.content}
					/>
				)
			) : null}
			{turn.looseMessages.map((message) =>
				isTriggerMessage(message) ? (
					<TriggerReferenceCard key={message.id} message={message} />
				) : message.content.length > 0 ? (
					<MessageBubble
						attachments={message.attachments}
						author={message.role === "user" ? "user" : "agent"}
						key={message.id}
						text={message.content}
					/>
				) : null,
			)}
			{blocks.map((block, index) => {
				if (block.kind === "text") {
					return block.part.kind === "text" ? (
						<AssistantMarkdown key={block.part.id} text={block.part.text} />
					) : null;
				}

				if (block.kind === "tools") {
					const tools = block.tools.flatMap((part) => (part.kind === "tool" ? [part.tool] : []));

					return (
						<ToolGroup
							isActive={turn.activity.streaming && index === blocks.length - 1}
							key={block.groupId}
							tools={tools}
						/>
					);
				}

				if (block.part.kind !== "tool") {
					return null;
				}
				if (block.part.tool.tool === "present_options") {
					return (
						<PresentOptionsCard
							key={block.part.id}
							onSelect={onSelectOption}
							tool={block.part.tool}
						/>
					);
				}
				return <ArtifactChip key={block.part.id} onOpen={onOpenArtifact} tool={block.part.tool} />;
			})}
			{lastIsToolGroup ? null : (
				<ActivitySummaryLine
					activity={turn.activity}
					runningToolLabel={runningToolLabel(turn.parts)}
					visibleTextStreaming={turn.visibleTextStreaming}
				/>
			)}
		</View>
	);
}, turnPropsEqual);

function payloadString(payload: Record<string, unknown>, key: string): string | null {
	const value = payload[key];
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function payloadRawString(payload: Record<string, unknown>, key: string): string | null {
	const value = payload[key];
	return typeof value === "string" ? value : null;
}

function payloadRecord(
	payload: Record<string, unknown>,
	key: string,
): Record<string, unknown> | undefined {
	const value = payload[key];
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;
}

function toolCompletionStatus(
	status: string | null,
	output: Record<string, unknown> | undefined,
): "completed" | "error" | "pending" {
	if (status !== "failed") {
		return "completed";
	}

	return payloadString(output ?? {}, "code") === "needs_approval" ? "pending" : "error";
}

function appEventThreadId(event: AppEvent): string | null {
	const payloadThreadId = payloadString(event.payload, "threadId");

	if (payloadThreadId) {
		return payloadThreadId;
	}

	return event.aggregateType === "thread" ? event.aggregateId : null;
}

function appEventMessage(event: AppEvent): ThreadMessage | null {
	const parsed = threadMessageSchema.safeParse(event.payload.message);

	return parsed.success ? parsed.data : null;
}

function appEventThread(event: AppEvent): Session | null {
	const parsed = sessionSchema.safeParse(event.payload.thread);

	return parsed.success ? parsed.data : null;
}

// The session sheet — one full-screen panel that slides up from the bottom for
// every chat surface (screens.md §3): a fresh draft (/sessions/new), the
// session it becomes on first send (admitted in place — no route swap), and
// any existing session opened from Home, Activity, or a notification. Drives
// the real agent runtime: send → stream deltas/tools over SSE, with a stop
// control mid-generation.
export function ChatScreen() {
	const insets = useSafeAreaInsets();
	const {
		draft,
		seed,
		sessionId: routeSessionId,
	} = useLocalSearchParams<{
		draft?: string;
		seed?: string;
		sessionId: string;
	}>();
	const startedAsDraft = !routeSessionId || routeSessionId === NEW_SESSION_SEGMENT;
	const threadId = startedAsDraft ? undefined : routeSessionId;
	const { bootstrap, session } = useAuth();
	const globalEvents = useGlobalEvents();

	// Draft mode keeps the "New chat" header fallback after the thread is
	// admitted in place; the header "+" re-enters it on an open session.
	const [draftMode] = useState(startedAsDraft);
	const [messages, setMessages] = useState<ThreadMessage[]>([]);
	const [thread, setThread] = useState<Session | null>(null);
	// Seeded flows (conversational automation create/edit) prefill the draft;
	// the seed is never auto-sent — the user always pulls the trigger.
	const [value, setValue] = useState(() => (startedAsDraft ? (draft ?? seed ?? "").trim() : ""));
	const [attachments, setAttachments] = useState<ChatAttachmentDraft[]>([]);
	const [permissionMode, setPermissionMode] = useState<ChatPermissionMode>(
		DEFAULT_CHAT_COMPOSER_MODE,
	);
	const [streaming, setStreaming] = useState(false);
	const [visibleGenerationActive, setVisibleGenerationActive] = useState(false);
	// Note: this is the *run* id from the wire (turn.session.id), not the thread.
	const [sessionId, setSessionId] = useState<string | null>(null);
	const [activeTurnId, setActiveTurnId] = useState<string | null>(null);
	// The email-draft artifact currently open in the bottom-sheet module (tapped
	// from its transcript chip), or null when the sheet is closed.
	const [activeArtifactId, setActiveArtifactId] = useState<string | null>(null);
	// The capture whose transcript drawer is open (tapped from a recording chip),
	// or null when the drawer is closed.
	const [activeCaptureId, setActiveCaptureId] = useState<string | null>(null);
	// The document whose viewer drawer is open (tapped from the artifacts sheet).
	const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
	// The automation whose overview drawer is open (tapped from the artifacts sheet).
	const [activeAutomationId, setActiveAutomationId] = useState<string | null>(null);
	// The session artifacts sheet (header button) — the index of everything in
	// this chat: email drafts, documents, and the recording transcript.
	const [artifactsOpen, setArtifactsOpen] = useState(false);
	// Live, event-sourced turn state (ordered parts + activity), keyed by turnId.
	// Persisted messages remain the source of truth for history; this carries the
	// chronological tool/text interleave + the bottom "thinking" line per turn.
	const [turnRuntime, setTurnRuntime] = useState<Record<string, TurnRuntime>>({});
	// The just-sent line, rendered the instant the user hits send — the real
	// message replaces it when the turn comes back, so sending reads as one
	// uninterrupted motion instead of a wait.
	const [pendingUserText, setPendingUserText] = useState<string | null>(null);
	const [queuedMessages, setQueuedMessages] = useState<QueuedLocalMessage[]>([]);
	const [queueSendingId, setQueueSendingId] = useState<string | null>(null);
	const [queueRetryTick, setQueueRetryTick] = useState(0);
	const [error, setError] = useState<string | null>(null);
	const dictation = useDictation({
		onTranscript: (text) => setValue((prev) => [prev.trim(), text].filter(Boolean).join(" ")),
	});
	const headerTitlePending = useSessionTitlePending(thread);
	const activeThreadId = thread?.id ?? threadId ?? null;
	const routeThreadId = !startedAsDraft && threadId ? threadId : null;
	const threadMessagesQuery = useApiQuery(
		queryKeys.threadMessages(routeThreadId ?? "draft"),
		useCallback(
			(token: string) => {
				if (!routeThreadId) {
					throw new Error("Missing thread id.");
				}

				return listThreadMessages(token, routeThreadId);
			},
			[routeThreadId],
		),
		{ enabled: routeThreadId !== null },
	);
	const threadEventsQuery = useApiQuery(
		queryKeys.threadEvents(routeThreadId ?? "draft"),
		useCallback(
			(token: string) => {
				if (!routeThreadId) {
					throw new Error("Missing thread id.");
				}

				return listThreadEvents(token, routeThreadId);
			},
			[routeThreadId],
		),
		{ enabled: routeThreadId !== null },
	);
	const approvalsQuery = useApiQuery(
		queryKeys.threadApprovals(activeThreadId ?? "none"),
		useCallback(
			(token: string) => {
				if (!activeThreadId) {
					throw new Error("Missing thread id.");
				}

				return listApprovals({
					sessionId: activeThreadId,
					status: "pending",
					token,
				});
			},
			[activeThreadId],
		),
		{ enabled: activeThreadId !== null },
	);
	const approvals = approvalsQuery.data ?? [];
	const loading =
		routeThreadId !== null && (threadMessagesQuery.loading || thread?.id !== routeThreadId);
	const visibleError = error ?? threadMessagesQuery.error;

	const processedGlobalSeqByThreadRef = useRef<Record<string, number>>({});
	const scrollRef = useRef<ScrollView>(null);
	const mountedRef = useRef(false);
	const queueRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const authSessionRef = useRef(session);
	const activeThreadIdRef = useRef<string | null>(activeThreadId);
	const queuedMessagesRef = useRef<QueuedLocalMessage[]>([]);
	const queueSendingRef = useRef(false);

	useEffect(() => {
		if (thread?.permissionMode) {
			setPermissionMode(thread.permissionMode);
		}
	}, [thread?.permissionMode]);

	const discardQueuedAttachments = useCallback((discardedAttachments: ChatAttachmentDraft[]) => {
		const authSession = authSessionRef.current;
		const storagePaths = Array.from(
			new Set(
				discardedAttachments
					.map((attachment) => attachment.storagePath)
					.filter((storagePath): storagePath is string => Boolean(storagePath)),
			),
		);

		if (!authSession || storagePaths.length === 0) {
			return;
		}

		for (const storagePath of storagePaths) {
			void deleteStorageObject({
				accessToken: authSession.access_token,
				storagePath,
			}).catch(() => undefined);
		}
	}, []);

	useEffect(() => {
		authSessionRef.current = session;
	}, [session]);

	useEffect(() => {
		queuedMessagesRef.current = queuedMessages;
	}, [queuedMessages]);

	useEffect(() => {
		if (activeThreadIdRef.current !== activeThreadId) {
			queueSendingRef.current = false;
			setQueueSendingId(null);
			setQueuedMessages((current) => {
				discardQueuedAttachments(current.flatMap((message) => message.attachments));
				return [];
			});

			if (queueRetryTimerRef.current) {
				clearTimeout(queueRetryTimerRef.current);
				queueRetryTimerRef.current = null;
			}
		}

		activeThreadIdRef.current = activeThreadId;
	}, [activeThreadId, discardQueuedAttachments]);

	// Route swaps reuse this sheet instance in a Stack; clear route-local state so
	// stale content never flashes while the new thread query hydrates.
	useEffect(() => {
		if (routeThreadId && thread && thread.id !== routeThreadId) {
			setMessages([]);
			setThread(null);
			setTurnRuntime({});
			setStreaming(false);
			setVisibleGenerationActive(false);
			setSessionId(null);
			setActiveTurnId(null);
			setPendingUserText(null);
		}
	}, [routeThreadId, thread]);

	// Load the session's history from TanStack Query. Revisits paint from memory
	// immediately, while fresh reads still seed the existing local state machine.
	useEffect(() => {
		const response = threadMessagesQuery.data;

		if (!response || !routeThreadId || response.thread.id !== routeThreadId) {
			return;
		}

		const loadedMessages = sortThreadMessages(response.messages);
		setMessages((current) =>
			thread?.id === response.thread.id
				? mergeThreadMessages(current, loadedMessages)
				: loadedMessages,
		);
		setThread(response.thread);

		const activeAssistant = loadedMessages.find(
			(message) =>
				message.role === "assistant" && message.status === "streaming" && message.sessionId,
		);
		setActiveTurnId(activeAssistant?.turnId ?? null);
		setStreaming(Boolean(activeAssistant));
		setVisibleGenerationActive(Boolean(activeAssistant));
		setSessionId(activeAssistant?.sessionId ?? null);
	}, [routeThreadId, thread?.id, threadMessagesQuery.data]);

	// Past turns' tool cards (and the modules they open) live only in the durable
	// event log, never in the text-only messages — so a reload would drop them.
	// Seed the per-turn runtime from the coalesced history; the live global stream
	// still owns the in-flight turn (excluded server-side), and `updateTurn`
	// ignores replays of turns this seed has already settled.
	useEffect(() => {
		const response = threadEventsQuery.data;

		if (!response || response.events.length === 0) {
			return;
		}

		const seeded = buildRuntimeFromHistory(response.events);
		setTurnRuntime((current) => ({ ...current, ...seeded }));
	}, [threadEventsQuery.data]);

	// Pending approvals for this session render inline where the turn paused
	// (screens.md §3) — refreshed when the run yields for input or settles.
	const refreshApprovals = useRef<() => void>(() => undefined);

	useEffect(() => {
		refreshApprovals.current = () => void approvalsQuery.refresh();
	}, [approvalsQuery.refresh]);

	async function decideSessionApproval(
		approvalId: string,
		request: AgentToolApprovalDecisionRequest,
	) {
		if (!session) {
			return;
		}

		await decideApproval({
			approvalId,
			request,
			token: session.access_token,
		});
		void queryClient.invalidateQueries({ queryKey: queryKeys.approvalsPending });
		if (activeThreadId) {
			void queryClient.invalidateQueries({ queryKey: queryKeys.threadApprovals(activeThreadId) });
		}
		refreshApprovals.current();
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: applyAppEvent only uses refs/state setters and session-scoped artifact refresh.
	useEffect(() => {
		if (!activeThreadId) {
			return;
		}

		const lastProcessed = processedGlobalSeqByThreadRef.current[activeThreadId] ?? 0;
		const relevantEvents = globalEvents.events
			.filter((event) => event.seq > lastProcessed && appEventThreadId(event) === activeThreadId)
			.sort((left, right) => left.seq - right.seq);
		let nextProcessed = lastProcessed;

		for (const event of relevantEvents) {
			applyAppEvent(event);
			nextProcessed = Math.max(nextProcessed, event.seq);
		}

		processedGlobalSeqByThreadRef.current[activeThreadId] = nextProcessed;
	}, [activeThreadId, globalEvents.events]);

	// Abort any in-flight stream on unmount.
	useEffect(() => {
		mountedRef.current = true;

		return () => {
			mountedRef.current = false;
			queueSendingRef.current = false;
			discardQueuedAttachments(queuedMessagesRef.current.flatMap((message) => message.attachments));
		};
	}, [discardQueuedAttachments]);

	useEffect(() => {
		return () => {
			if (queueRetryTimerRef.current) {
				clearTimeout(queueRetryTimerRef.current);
			}
		};
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: FIFO flush is keyed on queue/live state; helpers only touch refs and state setters.
	useEffect(() => {
		if (streaming || visibleGenerationActive) {
			return;
		}

		const next = queuedMessages[0];
		if (
			!session ||
			!thread ||
			!next ||
			next.error ||
			queueSendingRef.current ||
			queueRetryTimerRef.current
		) {
			return;
		}

		const activeSession = session;
		const activeThread = thread;
		const flushThreadId = activeThread.id;

		async function flushQueuedMessage() {
			queueSendingRef.current = true;
			setQueueSendingId(next.id);
			setError(null);

			try {
				const turn = await sendThreadMessage(
					activeSession.access_token,
					activeThread.id,
					next.request,
				);

				if (!mountedRef.current || activeThreadIdRef.current !== flushThreadId) {
					return;
				}

				applyAcceptedTurn(turn);
				setQueuedMessages((current) =>
					current[0]?.id === next.id
						? current.slice(1)
						: current.filter((message) => message.id !== next.id),
				);
			} catch (flushError) {
				if (!mountedRef.current || activeThreadIdRef.current !== flushThreadId) {
					return;
				}

				if (isThreadBusyError(flushError)) {
					scheduleQueueRetry();
					return;
				}

				setQueuedMessages((current) =>
					current.map((message) =>
						message.id === next.id
							? {
									...message,
									error:
										flushError instanceof Error
											? flushError.message
											: "Failed to send queued message.",
								}
							: message,
					),
				);
			} finally {
				if (mountedRef.current && activeThreadIdRef.current === flushThreadId) {
					queueSendingRef.current = false;
					setQueueSendingId(null);
				}
			}
		}

		void flushQueuedMessage();
	}, [queueRetryTick, queuedMessages, session, streaming, thread, visibleGenerationActive]);

	function patchThreadMessageCache(threadIdToPatch: string, nextMessages: ThreadMessage[]) {
		queryClient.setQueryData<ThreadMessageListResponse>(
			queryKeys.threadMessages(threadIdToPatch),
			(current) =>
				current
					? {
							...current,
							messages: sortThreadMessages(mergeThreadMessages(current.messages, nextMessages)),
						}
					: current,
		);
	}

	function patchThreadCache(nextThread: Session) {
		queryClient.setQueryData<ThreadMessageListResponse>(
			queryKeys.threadMessages(nextThread.id),
			(current) => (current ? { ...current, thread: nextThread } : current),
		);
	}

	function applyAcceptedTurn(
		turn: ThreadMessageSendResponse,
		options: { canonicalizeDraft?: boolean } = {},
	) {
		setThread(turn.thread);
		queryClient.setQueryData<ThreadMessageListResponse>(
			queryKeys.threadMessages(turn.thread.id),
			(current) => ({
				messages: sortThreadMessages(
					mergeThreadMessages(current?.messages ?? [], [turn.userMessage, turn.assistantMessage]),
				),
				thread: turn.thread,
			}),
		);
		setSessionId(turn.session.id);
		setActiveTurnId(turn.session.turnId);
		setStreaming(true);
		setVisibleGenerationActive(true);
		setMessages((current) =>
			mergeThreadMessages(current, [turn.userMessage, turn.assistantMessage]),
		);
		setPendingUserText(null);

		if (options.canonicalizeDraft) {
			// Make the URL canonical without remounting: the screen already holds
			// the thread, so the history-load effect short-circuits on the new id.
			router.setParams({ sessionId: turn.thread.id });
		}
	}

	function scheduleQueueRetry() {
		if (queueRetryTimerRef.current) {
			return;
		}

		queueRetryTimerRef.current = setTimeout(() => {
			queueRetryTimerRef.current = null;
			if (!mountedRef.current) {
				return;
			}
			setQueueRetryTick((tick) => tick + 1);
		}, THREAD_BUSY_RETRY_MS);
	}

	// Fold one stream event into a turn's ordered parts / activity. Lazily seeds a
	// streaming runtime so the bottom "thinking" line appears the instant a turn
	// begins, before any text or tool arrives.
	function updateTurn(turnId: string, event: TurnEvent) {
		setTurnRuntime((current) => {
			const existing = current[turnId];
			// A settled turn — seeded from durable history or already completed — is
			// authoritative. Ignore replayed global-stream events for it (the buffer
			// can still hold a just-finished turn that history also returned), which
			// would otherwise double its text. Live turns stay streaming until their
			// run completes, so this never drops in-flight events.
			if (existing && !existing.activity.streaming) {
				return current;
			}

			return {
				...current,
				[turnId]: applyTurnEvent(existing ?? emptyTurnRuntime(true), event),
			};
		});
	}

	function applyAppEvent(event: AppEvent) {
		if (event.type === "thread.created" || event.type === "thread.updated") {
			const nextThread = appEventThread(event);

			if (nextThread) {
				setThread(nextThread);
				patchThreadCache(nextThread);
			}

			return;
		}

		const turnId = payloadString(event.payload, "turnId");

		if (event.type === "turn.admitted" || event.type === "run.started") {
			setStreaming(true);
			setVisibleGenerationActive(true);
			setSessionId(payloadString(event.payload, "sessionId"));
			setActiveTurnId(turnId);

			if (turnId) {
				updateTurn(turnId, { kind: "streaming", streaming: true });
			}

			return;
		}

		if (event.type === "message.created" || event.type === "message.completed") {
			const message = appEventMessage(event);

			if (message) {
				setActiveTurnId(message.turnId);
				setMessages((current) => mergeThreadMessages(current, [message]));
				patchThreadMessageCache(message.threadId, [message]);

				if (event.type === "message.completed") {
					// Fallback for missed deltas (late join / replay gap): append the
					// final content as a text part if the turn built none from deltas.
					updateTurn(message.turnId, {
						content: message.content,
						kind: "seed-text",
						messageId: message.id,
					});
				} else {
					updateTurn(message.turnId, { kind: "streaming", streaming: true });
				}
			}

			if (event.type === "message.completed") {
				setVisibleGenerationActive(false);
			}

			return;
		}

		if (event.type === "message.delta") {
			const messageId = payloadString(event.payload, "messageId");
			const delta = payloadRawString(event.payload, "delta");

			if (turnId) {
				setActiveTurnId(turnId);
			}
			setVisibleGenerationActive(true);

			if (turnId && messageId && delta !== null) {
				updateTurn(turnId, { delta, kind: "text", messageId });
			}

			return;
		}

		if (event.type === "message.text.completed") {
			if (turnId) {
				setActiveTurnId(turnId);
				updateTurn(turnId, { kind: "text-completed" });
			}

			setVisibleGenerationActive(false);
			return;
		}

		if (event.type === "tool.started") {
			const toolCallId = payloadString(event.payload, "toolCallId");
			const toolName = payloadString(event.payload, "toolName");

			if (!toolCallId || !toolName || !turnId) {
				return;
			}

			updateTurn(turnId, {
				callId: toolCallId,
				input: payloadRecord(event.payload, "input"),
				kind: "tool-started",
				tool: toolName,
			});
			return;
		}

		if (event.type === "tool.completed") {
			const toolCallId = payloadString(event.payload, "toolCallId");
			const output = payloadRecord(event.payload, "output");
			const status = toolCompletionStatus(payloadString(event.payload, "status"), output);

			if (!toolCallId || !turnId) {
				return;
			}

			updateTurn(turnId, {
				callId: toolCallId,
				kind: "tool-completed",
				output,
				outputTruncated: event.payload.outputTruncated === true,
				status,
				tool: payloadString(event.payload, "toolName") ?? undefined,
			});
			return;
		}

		if (event.type === "reasoning.summary") {
			const phrase = payloadString(event.payload, "phrase");

			if (turnId && phrase) {
				updateTurn(turnId, { kind: "summary", phrase });
			}

			return;
		}

		if (event.type === "input.requested") {
			// The run yielded — usually a tool approval. Surface it inline.
			refreshApprovals.current();
			return;
		}

		if (event.type === "run.completed" || event.type === "run.failed") {
			setStreaming(false);
			setVisibleGenerationActive(false);
			setSessionId(null);
			setActiveTurnId(null);
			refreshApprovals.current();

			if (turnId) {
				updateTurn(turnId, { kind: "streaming", streaming: false });
			}

			if (event.type === "run.failed") {
				const message = payloadString(event.payload, "message");

				if (message) {
					setError(message);
				}
			}

			return;
		}
	}

	function updateAttachment(localId: string, patch: Partial<ChatAttachmentDraft>) {
		setAttachments((current) =>
			current.map((attachment) =>
				attachment.localId === localId ? { ...attachment, ...patch } : attachment,
			),
		);
	}

	async function addAttachments(choice: AttachmentChoice) {
		if (!session || streaming) {
			return;
		}

		// The upload path is keyed on the Supabase auth uid (see the chat-attachments
		// storage RLS), which is exactly session.user.id. Derive it from the session —
		// already guaranteed non-null above — rather than the bootstrap response, which
		// can still be null while the account sync is in flight or after it has failed,
		// leaving a genuinely signed-in user unable to attach.
		const userId = session.user.id;

		const remaining = MAX_CHAT_IMAGES - attachments.length;

		if (remaining <= 0) {
			setError(`You can attach up to ${MAX_CHAT_IMAGES} images.`);
			return;
		}

		if (!thread) {
			setError("The session is still loading — try again in a moment.");
			return;
		}

		const activeThread = thread;

		try {
			setError(null);
			const assets = await pickImages(choice, remaining);

			if (assets.length === 0) {
				return;
			}

			for (const asset of assets) {
				const localId = createLocalAttachmentId();
				const draft: ChatAttachmentDraft = {
					height: asset.height > 0 ? asset.height : null,
					localId,
					mimeType: "image/jpeg",
					progress: 0,
					sizeBytes: asset.fileSize ?? 0,
					status: "compressing",
					uri: asset.uri,
					width: asset.width > 0 ? asset.width : null,
				};

				setAttachments((current) =>
					current.length >= MAX_CHAT_IMAGES ? current : [...current, draft],
				);

				try {
					const normalized = await normalizeImage(asset);
					updateAttachment(localId, {
						...normalized,
						progress: 0,
						status: "uploading",
					});
					const storagePath = await uploadToStorage(normalized, {
						accessToken: session.access_token,
						onProgress: (progress) => updateAttachment(localId, { progress }),
						threadId: activeThread.id,
						userId,
					});

					updateAttachment(localId, {
						progress: 1,
						status: "uploaded",
						storagePath,
					});
				} catch (attachmentError) {
					updateAttachment(localId, {
						error:
							attachmentError instanceof Error ? attachmentError.message : String(attachmentError),
						progress: 0,
						status: "failed",
					});
				}
			}
		} catch (pickError) {
			setError(pickError instanceof Error ? pickError.message : String(pickError));
		}
	}

	function removeAttachment(localId: string) {
		setAttachments((current) => {
			const target = current.find((attachment) => attachment.localId === localId);

			if (target?.storagePath && session) {
				void deleteStorageObject({
					accessToken: session.access_token,
					storagePath: target.storagePath,
				}).catch(() => undefined);
			}

			return current.filter((attachment) => attachment.localId !== localId);
		});
	}

	function enqueueLocalMessage(
		request: ThreadMessageCreateRequest,
		queuedAttachments: ChatAttachmentDraft[],
	): boolean {
		if (queuedMessages.length >= MAX_QUEUED_MESSAGES) {
			setError(`You can queue up to ${MAX_QUEUED_MESSAGES} messages.`);
			return false;
		}

		setQueuedMessages((current) =>
			current.length >= MAX_QUEUED_MESSAGES
				? current
				: [
						...current,
						{
							attachments: queuedAttachments.map((attachment) => ({ ...attachment })),
							id: Crypto.randomUUID(),
							request,
						},
					],
		);
		setError(null);
		return true;
	}

	function isQueuedMessageLocked(id: string): boolean {
		return queueSendingRef.current && queuedMessagesRef.current[0]?.id === id;
	}

	function removeQueuedMessage(id: string) {
		if (isQueuedMessageLocked(id)) {
			return;
		}

		setQueuedMessages((current) => {
			const target = current.find((message) => message.id === id);

			if (target) {
				discardQueuedAttachments(target.attachments);
			}

			return current.filter((message) => message.id !== id);
		});
	}

	function editQueuedMessage(message: QueuedLocalMessage) {
		if (isQueuedMessageLocked(message.id)) {
			return;
		}

		setQueuedMessages((current) => current.filter((queued) => queued.id !== message.id));
		setValue(message.request.content);
		setAttachments((current) => {
			discardQueuedAttachments(current);
			return message.attachments;
		});
		setError(null);
	}

	function changePermissionMode(mode: ChatPermissionMode) {
		setPermissionMode(mode);
		if (!session) {
			return;
		}
		if (thread) {
			void updateThreadPermissionMode(session.access_token, thread.id, {
				permissionMode: mode,
			})
				.then((response) => setThread(response.thread))
				.catch((modeError) =>
					setError(modeError instanceof Error ? modeError.message : String(modeError)),
				);
		} else {
			void updateAgentAccountPolicy(session.access_token, {
				chatComposerMode: mode,
			}).catch(() => undefined);
		}
	}

	async function send(explicit?: string) {
		const content = (explicit ?? value).trim();
		const sendSnapshot = { attachments, content };
		const attachmentPayload = attachments
			.map(uploadedAttachmentCreate)
			.filter((attachment): attachment is AttachmentCreate => attachment !== null);
		const hasPendingAttachments = attachments.some(
			(attachment) => attachment.status !== "uploaded",
		);
		const request: ThreadMessageCreateRequest = {
			attachments: attachmentPayload,
			clientMessageId: Crypto.randomUUID(),
			content,
			permissionMode,
		};

		if (!session || hasPendingAttachments || (!content && attachmentPayload.length === 0)) {
			return;
		}

		if (
			streaming ||
			visibleGenerationActive ||
			queueSendingRef.current ||
			queuedMessages.length > 0
		) {
			if (!thread) {
				setError("The session is still starting - try again in a moment.");
				return;
			}

			if (enqueueLocalMessage(request, attachments)) {
				setValue("");
				setAttachments([]);
			}
			return;
		}

		if (threadId && !thread) {
			setError("The session is still loading — try again in a moment.");
			return;
		}

		const target = thread;

		setValue("");
		setAttachments([]);
		setError(null);
		setStreaming(true);
		setVisibleGenerationActive(true);
		setActiveTurnId(null);
		setPendingUserText(content || null);

		const token = session.access_token;

		try {
			// First send from a draft admits the thread; later sends append to it.
			const turn = target
				? await sendThreadMessage(token, target.id, request)
				: await admitThreadMessage(token, request);

			applyAcceptedTurn(turn, { canonicalizeDraft: !target });
		} catch (sendError) {
			setStreaming(false);
			setVisibleGenerationActive(false);
			setSessionId(null);
			setActiveTurnId(null);
			setPendingUserText(null);

			if (target && isThreadBusyError(sendError) && enqueueLocalMessage(request, attachments)) {
				return;
			}

			const recovered = recoverComposerAfterFailedSend(sendSnapshot);
			setValue(recovered.value);
			setAttachments(recovered.attachments);

			setError(sendError instanceof Error ? sendError.message : String(sendError));
		}
	}

	async function stop() {
		if (!session || !thread) {
			return;
		}

		setStreaming(false);
		setVisibleGenerationActive(false);
		setActiveTurnId(null);

		await stopThreadGeneration({
			sessionId: sessionId ?? undefined,
			threadId: thread.id,
			token: session.access_token,
		}).catch((stopError) => {
			setError(stopError instanceof Error ? stopError.message : String(stopError));
		});

		setSessionId(null);
	}

	const orderedMessages = useMemo(() => sortThreadMessages(messages), [messages]);
	const chatTurns = useMemo(
		() => buildChatTurns(orderedMessages, turnRuntime),
		[orderedMessages, turnRuntime],
	);
	// Existing automations power the "/" slash menu's mention list (edit one).
	const automationsQuery = useApiQuery(
		queryKeys.automations,
		useCallback((token: string) => listAutomations(token), []),
	);
	const slashAutomations = useMemo<SlashAutomation[]>(
		() =>
			(automationsQuery.data ?? []).map((item) => ({
				description: item.automation.description,
				id: item.automation.id,
				name: item.automation.name,
			})),
		[automationsQuery.data],
	);

	// Everything this chat produced — email drafts, documents, and the recording
	// transcript — for the header artifacts sheet.
	const sessionArtifacts = useMemo(
		() =>
			sessionArtifactsFromTurns(
				chatTurns,
				thread?.captureId ? { id: thread.captureId, title: thread.title ?? "Recording" } : null,
			),
		[chatTurns, thread?.captureId, thread?.title],
	);

	// Open the right drawer for a tapped artifact, closing the index sheet first
	// so two sheets never stack.
	function openArtifact(entry: SessionArtifactEntry) {
		setArtifactsOpen(false);

		if (entry.kind === "email") {
			setActiveArtifactId(entry.id);
		} else if (entry.kind === "document") {
			setActiveDocumentId(entry.id);
		} else if (entry.kind === "automation") {
			setActiveAutomationId(entry.id);
		} else {
			setActiveCaptureId(entry.id);
		}
	}
	// Stable callback for present_options buttons → send the chosen label as the
	// next user message. A ref keeps the latest `send` without breaking memoized turns.
	const sendRef = useRef(send);
	sendRef.current = send;
	const handleSelectOption = useCallback((label: string) => {
		void sendRef.current(label);
	}, []);

	const turnIds = useMemo(() => new Set(chatTurns.map((turn) => turn.id)), [chatTurns]);
	const showTrailingActivity = streaming && (!activeTurnId || !turnIds.has(activeTurnId));
	const activeRuntime = activeTurnId ? turnRuntime[activeTurnId] : undefined;

	// Drafts read "New chat"; once a turn is admitted the header shows a
	// skeleton strip (never the raw first message) until the generated title
	// lands via thread.updated.
	const headerTitle = thread?.title?.trim() || (draftMode ? "New chat" : "Session");
	const showWelcome =
		draftMode && !loading && !thread && chatTurns.length === 0 && pendingUserText === null;
	const firstName = bootstrap?.profile.displayName?.trim().split(/\s+/)[0] ?? "there";

	return (
		<SafeAreaView edges={["bottom"]} style={styles.safe}>
			{/* Sheet chrome, Linear's panel header: close on the left, title centered,
			    and a single artifacts button on the right that opens this chat's
			    drafts/documents/transcripts. Sides share a width so the title stays
			    optically centered. */}
			<View style={[styles.sheetHeader, { paddingTop: headerBarPaddingTop(insets.top) }]}>
				<View style={styles.headerSide}>
					<IconButton
						accessibilityLabel="Close"
						background={colors.surface}
						diameter={36}
						name="close"
						onPress={() => router.back()}
					/>
				</View>
				{headerTitlePending ? (
					<View style={styles.headerTitleSkeleton}>
						<TitleSkeleton />
					</View>
				) : (
					<Text numberOfLines={1} style={styles.headerTitle}>
						{headerTitle}
					</Text>
				)}
				<View style={[styles.headerSide, styles.headerActions]}>
					{thread ? (
						<IconButton
							accessibilityLabel="Artifacts"
							background={colors.surface}
							diameter={36}
							name="files"
							onPress={() => setArtifactsOpen(true)}
						/>
					) : null}
				</View>
			</View>
			<KeyboardAvoidingView
				behavior={Platform.OS === "ios" ? "padding" : undefined}
				style={styles.body}
			>
				{loading ? (
					<View style={styles.loading}>
						<ActivityIndicator color={colors.inkSubtle} size="small" />
					</View>
				) : showWelcome ? (
					<View style={styles.welcome}>
						<View style={styles.welcomeBody}>
							<Text style={styles.greeting}>Hi {firstName}</Text>
							<Text style={styles.welcomeHint}>Ask anything, or tell Unison what you need</Text>
							{visibleError ? <Text style={styles.error}>{visibleError}</Text> : null}
						</View>
						<View style={styles.suggestions}>
							<SuggestionChips onSelect={setValue} suggestions={SUGGESTIONS} />
						</View>
					</View>
				) : (
					<ScrollView
						contentContainerStyle={styles.messages}
						onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
						ref={scrollRef}
					>
						{chatTurns.map((turn) => (
							<ChatTurnView
								key={turn.id}
								onOpenArtifact={setActiveArtifactId}
								onOpenCapture={setActiveCaptureId}
								onSelectOption={handleSelectOption}
								turn={turn}
							/>
						))}
						{pendingUserText !== null && pendingUserText.length > 0 ? (
							<MessageBubble author="user" text={pendingUserText} />
						) : null}
						{showTrailingActivity ? (
							<ActivitySummaryLine
								activity={
									(activeTurnId ? turnRuntime[activeTurnId]?.activity : undefined) ?? {
										streaming: true,
										summary: null,
									}
								}
								visibleTextStreaming={activeRuntime ? isVisibleTextStreaming(activeRuntime) : false}
							/>
						) : null}
						{approvals.length > 0 ? (
							<View style={styles.approvals}>
								{approvals.map((approval) => (
									<ApprovalCard
										approval={approval}
										key={approval.id}
										onDecide={(decision) => decideSessionApproval(approval.id, decision)}
									/>
								))}
							</View>
						) : null}
						{visibleError ? <Text style={styles.error}>{visibleError}</Text> : null}
					</ScrollView>
				)}
				<View style={styles.composer}>
					<AttachmentStrip attachments={attachments} onRemove={removeAttachment} />
					<QueuedMessageTray
						lockedId={queueSendingId}
						messages={queuedMessages}
						onEdit={editQueuedMessage}
						onRemove={removeQueuedMessage}
					/>
					<Composer
						attachments={attachments}
						autoFocus={draftMode}
						automations={slashAutomations}
						busy={visibleGenerationActive}
						dictating={dictation.dictating}
						onAddAttachments={thread ? addAttachments : undefined}
						onChangeText={setValue}
						onMic={dictation.toggle}
						onPermissionModeChange={changePermissionMode}
						onSend={() => send()}
						onStop={stop}
						permissionMode={permissionMode}
						showModel={false}
						value={value}
					/>
				</View>
			</KeyboardAvoidingView>
			<SessionArtifactsSheet
				entries={sessionArtifacts}
				onClose={() => setArtifactsOpen(false)}
				onSelect={openArtifact}
				visible={artifactsOpen}
			/>
			<EmailModuleSheet
				artifactId={activeArtifactId}
				onClose={() => setActiveArtifactId(null)}
				visible={activeArtifactId !== null}
			/>
			<CaptureTranscriptSheet
				captureId={activeCaptureId}
				onClose={() => setActiveCaptureId(null)}
				visible={activeCaptureId !== null}
			/>
			<DocumentSheet
				documentId={activeDocumentId}
				onClose={() => setActiveDocumentId(null)}
				visible={activeDocumentId !== null}
			/>
			<AutomationModuleSheet
				automationId={activeAutomationId}
				onClose={() => setActiveAutomationId(null)}
				visible={activeAutomationId !== null}
			/>
		</SafeAreaView>
	);
}

function QueuedMessageTray({
	lockedId,
	messages,
	onEdit,
	onRemove,
}: {
	lockedId?: string | null;
	messages: QueuedLocalMessage[];
	onEdit: (message: QueuedLocalMessage) => void;
	onRemove: (id: string) => void;
}) {
	if (messages.length === 0) {
		return null;
	}

	return (
		<View style={styles.queueTray}>
			{messages.map((message) => {
				const isLocked = lockedId === message.id;

				return (
					<View
						key={message.id}
						style={[styles.queuedMessage, message.error ? styles.queuedMessageError : null]}
					>
						<View style={styles.queuedMessageText}>
							<Text numberOfLines={3} style={styles.queuedMessageLabel}>
								{queuedMessageLabel(message.request)}
							</Text>
							{message.error ? (
								<Text numberOfLines={1} style={styles.queuedMessageStatusError}>
									{message.error}
								</Text>
							) : null}
						</View>
						<View style={styles.queuedMessageActions}>
							<IconButton
								accessibilityLabel="Edit queued message"
								background={colors.primarySoft}
								color={colors.inkMuted}
								diameter={28}
								disabled={isLocked}
								name="pencil"
								onPress={() => onEdit(message)}
								size={14}
							/>
							<IconButton
								accessibilityLabel="Remove queued message"
								background={colors.primarySoft}
								color={colors.inkMuted}
								diameter={28}
								disabled={isLocked}
								name="close"
								onPress={() => onRemove(message.id)}
								size={15}
							/>
						</View>
					</View>
				);
			})}
		</View>
	);
}

function queuedMessageLabel(request: ThreadMessageCreateRequest): string {
	const content = request.content.trim();

	if (content) {
		return content;
	}

	if (request.attachments.length === 1) {
		return "Image attachment";
	}

	return `${request.attachments.length} image attachments`;
}

function isThreadBusyError(error: unknown): boolean {
	return error instanceof MobileApiError && error.code === "thread_busy";
}

const styles = StyleSheet.create({
	approvals: {
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.lg,
		borderWidth: 1,
		overflow: "hidden",
		paddingVertical: spacing.xs,
	},
	body: {
		flex: 1,
	},
	composer: {
		paddingBottom: spacing.md,
		paddingHorizontal: spacing.lg,
		paddingTop: spacing.sm,
	},
	error: {
		...type.small,
		color: colors.danger,
	},
	greeting: {
		...type.h3,
		color: colors.ink,
		textAlign: "center",
	},
	headerActions: {
		justifyContent: "flex-end",
	},
	headerSide: {
		flexDirection: "row",
		gap: spacing.sm,
		// Two 36pt buttons + the gap: both sides reserve it so the title centers.
		minWidth: 36 * 2 + spacing.sm,
	},
	headerTitle: {
		...type.h6,
		color: colors.ink,
		flex: 1,
		textAlign: "center",
	},
	headerTitleSkeleton: {
		alignItems: "center",
		flex: 1,
	},
	loading: {
		alignItems: "center",
		flex: 1,
		justifyContent: "center",
	},
	messages: {
		gap: spacing.lg,
		padding: spacing.lg,
	},
	// The recording chip rides above its capture's prompt bubble, right-aligned
	// to read as an attachment on that user message.
	recordingChipRow: {
		alignSelf: "flex-end",
		maxWidth: "82%",
	},
	queueTray: {
		alignItems: "flex-end",
		gap: spacing.xs,
	},
	queuedMessage: {
		alignItems: "flex-start",
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.md,
		borderWidth: 1,
		flexDirection: "row",
		gap: spacing.xs,
		maxWidth: "92%",
		paddingHorizontal: spacing.sm,
		paddingVertical: spacing.xs,
	},
	queuedMessageActions: {
		flexDirection: "row",
		gap: 2,
	},
	queuedMessageError: {
		borderColor: colors.danger,
	},
	queuedMessageLabel: {
		...type.small,
		color: colors.inkMuted,
		textAlign: "right",
	},
	queuedMessageStatus: {
		...type.extrasmall,
		color: colors.inkSubtle,
		textAlign: "right",
	},
	queuedMessageStatusError: {
		...type.extrasmall,
		color: colors.danger,
		textAlign: "right",
	},
	queuedMessageText: {
		flexShrink: 1,
		minWidth: 0,
	},
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
	sheetHeader: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.sm,
		paddingBottom: spacing.sm,
		paddingHorizontal: spacing.lg,
	},
	suggestions: {
		paddingBottom: spacing.sm,
	},
	turn: {
		gap: spacing.sm,
	},
	welcome: {
		flex: 1,
		justifyContent: "flex-end",
	},
	welcomeBody: {
		alignItems: "center",
		flex: 1,
		gap: spacing.sm,
		justifyContent: "center",
		paddingHorizontal: spacing.lg,
	},
	welcomeHint: {
		...type.body,
		color: colors.inkMuted,
		textAlign: "center",
	},
});
