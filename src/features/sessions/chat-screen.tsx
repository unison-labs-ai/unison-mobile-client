import { groupParts, toolRowLabel } from "@unison/client-core";
import type {
	AgentToolApproval,
	AppEvent,
	AttachmentCreate,
	Session,
	ThreadMessage,
} from "@unison/contracts";
import { sessionSchema, threadMessageSchema } from "@unison/contracts";
import * as Crypto from "expo-crypto";
import { router, useLocalSearchParams } from "expo-router";
import { memo, useEffect, useMemo, useRef, useState } from "react";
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
	listThreadEvents,
	listThreadMessages,
	sendThreadMessage,
	stopThreadGeneration,
} from "../../lib/api";
import { queryClient } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import type { AttachmentChoice } from "../../ui/attachment-sheet";
import { Composer } from "../../ui/composer";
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
import { SuggestionChips } from "./components/suggestion-chips";
import { TitleSkeleton } from "./components/title-skeleton";
import { ToolGroup } from "./components/tool-group";
import { TriggerReferenceCard } from "./components/trigger-reference-card";
import { recoverComposerAfterFailedSend } from "./composer-send-state";
import { ArtifactChip, isEmailModuleTool } from "./modules/artifact-chip";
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
		isStandalone: (part) => part.kind === "tool" && isEmailModuleTool(part.tool.tool),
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

				return block.part.kind === "tool" ? (
					<ArtifactChip key={block.part.id} onOpen={onOpenArtifact} tool={block.part.tool} />
				) : null;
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
	// The session artifacts sheet (header button) — the index of everything in
	// this chat: email drafts, documents, and the recording transcript.
	const [artifactsOpen, setArtifactsOpen] = useState(false);
	const [approvals, setApprovals] = useState<AgentToolApproval[]>([]);
	// Live, event-sourced turn state (ordered parts + activity), keyed by turnId.
	// Persisted messages remain the source of truth for history; this carries the
	// chronological tool/text interleave + the bottom "thinking" line per turn.
	const [turnRuntime, setTurnRuntime] = useState<Record<string, TurnRuntime>>({});
	// The just-sent line, rendered the instant the user hits send — the real
	// message replaces it when the turn comes back, so sending reads as one
	// uninterrupted motion instead of a wait.
	const [pendingUserText, setPendingUserText] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(!startedAsDraft);
	const dictation = useDictation({
		onTranscript: (text) => setValue((prev) => [prev.trim(), text].filter(Boolean).join(" ")),
	});
	const headerTitlePending = useSessionTitlePending(thread);

	const processedGlobalSeqByThreadRef = useRef<Record<string, number>>({});
	const scrollRef = useRef<ScrollView>(null);
	const mountedRef = useRef(false);
	const activeThreadId = thread?.id ?? threadId ?? null;

	// Load the session's history. Avoids clobbering state once loaded.
	useEffect(() => {
		let cancelled = false;

		async function load() {
			if (!session || !threadId || thread?.id === threadId) {
				setLoading(false);
				return;
			}

			setLoading(true);

			try {
				const response = await listThreadMessages(session.access_token, threadId);

				if (!cancelled) {
					setMessages(sortThreadMessages(response.messages));
					setThread(response.thread);

					const activeAssistant = response.messages.find(
						(message) =>
							message.role === "assistant" && message.status === "streaming" && message.sessionId,
					);
					setActiveTurnId(activeAssistant?.turnId ?? null);
					setStreaming(Boolean(activeAssistant));
					setVisibleGenerationActive(Boolean(activeAssistant));
					setSessionId(activeAssistant?.sessionId ?? null);
				}
			} catch (loadError) {
				if (!cancelled) {
					setError(loadError instanceof Error ? loadError.message : String(loadError));
				}
			} finally {
				if (!cancelled) {
					setLoading(false);
				}
			}
		}

		void load();

		return () => {
			cancelled = true;
		};
	}, [session, threadId, thread?.id]);

	// Past turns' tool cards (and the modules they open) live only in the durable
	// event log, never in the text-only messages — so a reload would drop them.
	// Seed the per-turn runtime from the coalesced history; the live global stream
	// still owns the in-flight turn (excluded server-side), and `updateTurn`
	// ignores replays of turns this seed has already settled.
	useEffect(() => {
		if (!session || !threadId) {
			return;
		}

		let cancelled = false;

		listThreadEvents(session.access_token, threadId)
			.then((response) => {
				if (cancelled || response.events.length === 0) {
					return;
				}

				const seeded = buildRuntimeFromHistory(response.events);
				setTurnRuntime((current) => ({ ...current, ...seeded }));
			})
			.catch(() => {
				// Best-effort: a failed history fetch falls back to text-only past turns.
			});

		return () => {
			cancelled = true;
		};
	}, [session, threadId]);

	// Pending approvals for this session render inline where the turn paused
	// (screens.md §3) — refreshed when the run yields for input or settles.
	const refreshApprovals = useRef<() => void>(() => undefined);

	useEffect(() => {
		let cancelled = false;

		async function loadApprovals() {
			if (!session || !activeThreadId) {
				setApprovals([]);
				return;
			}

			try {
				const pending = await listApprovals({
					sessionId: activeThreadId,
					status: "pending",
					token: session.access_token,
				});

				if (!cancelled) {
					setApprovals(pending);
				}
			} catch {
				if (!cancelled) {
					setApprovals([]);
				}
			}
		}

		refreshApprovals.current = () => void loadApprovals();
		void loadApprovals();

		return () => {
			cancelled = true;
		};
	}, [session, activeThreadId]);

	async function decideSessionApproval(approvalId: string, decision: "approve" | "reject") {
		if (!session) {
			return;
		}

		await decideApproval({
			approvalId,
			request: { decision },
			token: session.access_token,
		});
		void queryClient.invalidateQueries({ queryKey: queryKeys.approvalsPending });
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
		};
	}, []);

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
			const status = payloadString(event.payload, "status") === "failed" ? "error" : "completed";

			if (!toolCallId || !turnId) {
				return;
			}

			updateTurn(turnId, {
				callId: toolCallId,
				kind: "tool-completed",
				output: payloadRecord(event.payload, "output"),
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

	async function send(explicit?: string) {
		const content = (explicit ?? value).trim();
		const sendSnapshot = { attachments, content };
		const attachmentPayload = attachments
			.map(uploadedAttachmentCreate)
			.filter((attachment): attachment is AttachmentCreate => attachment !== null);
		const hasPendingAttachments = attachments.some(
			(attachment) => attachment.status !== "uploaded",
		);

		if (
			!session ||
			streaming ||
			hasPendingAttachments ||
			(!content && attachmentPayload.length === 0)
		) {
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
			const clientMessageId = Crypto.randomUUID();
			const request = { attachments: attachmentPayload, clientMessageId, content };
			// First send from a draft admits the thread; later sends append to it.
			const turn = target
				? await sendThreadMessage(token, target.id, request)
				: await admitThreadMessage(token, request);

			setThread(turn.thread);
			setSessionId(turn.session.id);
			setActiveTurnId(turn.session.turnId);
			setMessages((current) =>
				mergeThreadMessages(current, [turn.userMessage, turn.assistantMessage]),
			);
			setPendingUserText(null);

			if (!target) {
				// Make the URL canonical without remounting: the screen already holds
				// the thread, so the history-load effect short-circuits on the new id.
				router.setParams({ sessionId: turn.thread.id });
			}
		} catch (sendError) {
			setStreaming(false);
			setVisibleGenerationActive(false);
			setSessionId(null);
			setActiveTurnId(null);
			setPendingUserText(null);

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
		} else {
			setActiveCaptureId(entry.id);
		}
	}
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
							{error ? <Text style={styles.error}>{error}</Text> : null}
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
										onOpenSession={() => undefined}
									/>
								))}
							</View>
						) : null}
						{error ? <Text style={styles.error}>{error}</Text> : null}
					</ScrollView>
				)}
				<View style={styles.composer}>
					<AttachmentStrip attachments={attachments} onRemove={removeAttachment} />
					<Composer
						attachments={attachments}
						autoFocus={draftMode}
						busy={visibleGenerationActive}
						dictating={dictation.dictating}
						onAddAttachments={thread ? addAttachments : undefined}
						onChangeText={setValue}
						onMic={dictation.toggle}
						onSend={() => send()}
						onStop={stop}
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
		</SafeAreaView>
	);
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
