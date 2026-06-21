import type {
	CapturePromptMetadata,
	SessionTriggerReference,
	ThreadMessage,
	ThreadMessageStreamEvent,
} from "@unison/contracts";
import { capturePromptMetadataSchema, sessionTriggerReferenceSchema } from "@unison/contracts";

import {
	type AssistantPart,
	applyTurnEvent,
	emptyTurnRuntime,
	isVisibleTextStreaming,
	type TurnActivity,
	type TurnEvent,
	type TurnRuntime,
} from "./parts";

// Triggered sessions open with a typed trigger reference instead of a user
// message; sessions from before the reference model stored the compiled
// automation runbook as the first message. Both render as cards, not bubbles.
export function triggerReferenceFromMessage(
	message: ThreadMessage,
): SessionTriggerReference | null {
	const parsed = sessionTriggerReferenceSchema.safeParse(message.metadata.triggerReference);

	return parsed.success ? parsed.data : null;
}

export function isLegacyAutomationRequestMessage(message: ThreadMessage): boolean {
	return (
		message.metadata.source === "automation.session_request" &&
		!triggerReferenceFromMessage(message)
	);
}

export function isTriggerMessage(message: ThreadMessage): boolean {
	return triggerReferenceFromMessage(message) !== null || isLegacyAutomationRequestMessage(message);
}

// An actionable capture (meeting/note) opens with a humanized prompt rendered as
// the user's own message, with the recording attached above it as a chip. This
// reads that chip's data off the message metadata; spoken requests carry none
// (their transcript is the message verbatim) and return null.
export function capturePromptFromMessage(message: ThreadMessage): CapturePromptMetadata | null {
	const parsed = capturePromptMetadataSchema.safeParse(message.metadata);

	return parsed.success ? parsed.data : null;
}

export type ChatTurn = {
	activity: TurnActivity;
	assistantMessages: ThreadMessage[];
	id: string;
	looseMessages: ThreadMessage[];
	// Chronologically-ordered text + tool parts to render for this turn.
	parts: AssistantPart[];
	userMessage: ThreadMessage | null;
	// True while user-facing text is streaming in — the activity summary line
	// hides for the duration (it shows only for reasoning/tool work).
	visibleTextStreaming: boolean;
};

const IDLE_ACTIVITY: TurnActivity = { streaming: false, summary: null };

function stringField(source: Record<string, unknown> | undefined, key: string): string | undefined {
	const value = source?.[key];
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function toolCompletionStatus(
	status: "completed" | "failed",
	output: Record<string, unknown> | undefined,
): "completed" | "error" | "pending" {
	if (status === "completed") {
		return "completed";
	}

	return stringField(output, "code") === "needs_approval" ? "pending" : "error";
}

// Historical / never-streamed turns have no live runtime: fall back to one text
// part per assistant message (tool cards for past turns are a later phase — D3).
function partsFromMessages(messages: ThreadMessage[]): AssistantPart[] {
	return messages
		.filter((message) => message.content.length > 0)
		.map((message) => ({ id: message.id, kind: "text" as const, text: message.content }));
}

export function sortThreadMessages(messages: ThreadMessage[]): ThreadMessage[] {
	return [...messages].sort((left, right) => {
		const bySequence = left.messageSeq - right.messageSeq;

		if (bySequence !== 0) {
			return bySequence;
		}

		return left.id.localeCompare(right.id);
	});
}

export function mergeThreadMessages(
	current: ThreadMessage[],
	incoming: ThreadMessage[],
): ThreadMessage[] {
	const byId = new Map<string, ThreadMessage>();

	for (const message of current) {
		byId.set(message.id, message);
	}

	for (const message of incoming) {
		byId.set(message.id, message);
	}

	return sortThreadMessages([...byId.values()]);
}

export function buildChatTurns(
	messages: ThreadMessage[],
	runtimeByTurn: Record<string, TurnRuntime> = {},
): ChatTurn[] {
	const turns: ChatTurn[] = [];
	const byUserId = new Map<string, ChatTurn>();
	const byTurnId = new Map<string, ChatTurn>();

	for (const message of sortThreadMessages(messages)) {
		if (message.role === "user") {
			const turn: ChatTurn = {
				activity: IDLE_ACTIVITY,
				assistantMessages: [],
				id: message.turnId,
				looseMessages: [],
				parts: [],
				userMessage: message,
				visibleTextStreaming: false,
			};
			turns.push(turn);
			byUserId.set(message.id, turn);
			byTurnId.set(message.turnId, turn);
			continue;
		}

		if (message.role === "assistant") {
			const parentTurn =
				(message.parentMessageId ? byUserId.get(message.parentMessageId) : undefined) ??
				byTurnId.get(message.turnId);

			if (parentTurn) {
				parentTurn.assistantMessages.push(message);
				continue;
			}
		}

		const looseTurn: ChatTurn = {
			activity: IDLE_ACTIVITY,
			assistantMessages: message.role === "assistant" ? [message] : [],
			id: message.turnId,
			looseMessages: message.role === "assistant" ? [] : [message],
			parts: [],
			userMessage: null,
			visibleTextStreaming: false,
		};
		turns.push(looseTurn);
		byTurnId.set(message.turnId, looseTurn);
	}

	// Prefer the live runtime's chronological parts; otherwise synthesize from the
	// persisted assistant messages so historical turns still render their text.
	for (const turn of turns) {
		const runtime = runtimeByTurn[turn.id];

		if (runtime && runtime.parts.length > 0) {
			turn.parts = runtime.parts;
		} else {
			turn.parts = partsFromMessages(turn.assistantMessages);
		}

		turn.activity = runtime?.activity ?? IDLE_ACTIVITY;
		turn.visibleTextStreaming = runtime ? isVisibleTextStreaming(runtime) : false;
	}

	return turns;
}

/**
 * Rebuild the per-turn runtime for a thread's settled turns from the durable
 * history events (`GET /v1/threads/:id/events`), so a cold reload renders past
 * turns' tool cards — not just text. Mirrors the live fold in chat-screen's
 * `applyAppEvent`, but reads the wire stream shape the history endpoint returns.
 * `input.requested` has no part on mobile (approvals render separately), so it
 * is skipped — the endpoint omits it anyway.
 */
export function buildRuntimeFromHistory(
	events: ThreadMessageStreamEvent[],
): Record<string, TurnRuntime> {
	const runtimes: Record<string, TurnRuntime> = {};

	const apply = (turnId: string, event: TurnEvent) => {
		runtimes[turnId] = applyTurnEvent(runtimes[turnId] ?? emptyTurnRuntime(false), event);
	};

	for (const event of events) {
		if (event.type === "error") {
			// A terminal error carries no turnId — stop whichever turns still read
			// as streaming (mirrors the live run.failed fold).
			for (const turnId of Object.keys(runtimes)) {
				if (runtimes[turnId]?.activity.streaming) {
					apply(turnId, { kind: "streaming", streaming: false });
				}
			}
			continue;
		}

		const turnId = "turnId" in event && typeof event.turnId === "string" ? event.turnId : null;

		if (!turnId) {
			continue;
		}

		switch (event.type) {
			case "message.delta":
				apply(turnId, { delta: event.delta, kind: "text", messageId: event.messageId });
				break;
			case "message.text.completed":
				apply(turnId, { kind: "text-completed" });
				break;
			case "message.completed":
				apply(turnId, {
					content: event.message.content,
					kind: "seed-text",
					messageId: event.message.id,
				});
				break;
			case "tool.started":
				apply(turnId, {
					callId: event.toolCallId,
					input: event.input,
					kind: "tool-started",
					tool: event.toolName,
				});
				break;
			case "tool.completed":
				apply(turnId, {
					callId: event.toolCallId,
					kind: "tool-completed",
					output: event.output,
					outputTruncated: event.outputTruncated,
					status: toolCompletionStatus(event.status, event.output),
					tool: event.toolName,
				});
				break;
			case "reasoning.summary":
				apply(turnId, { kind: "summary", phrase: event.phrase });
				break;
			case "session.completed":
				apply(turnId, { kind: "streaming", streaming: false });
				break;
			default:
				break;
		}
	}

	return runtimes;
}
