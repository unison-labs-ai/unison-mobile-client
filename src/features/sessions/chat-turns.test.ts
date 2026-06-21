// catalog: CLI-002
import { describe, expect, test } from "bun:test";
import type { ThreadMessage, ThreadMessageStreamEvent } from "@unison/contracts";
import { threadMessageFixture } from "@unison/testkit/fixtures";

import {
	buildChatTurns,
	buildRuntimeFromHistory,
	capturePromptFromMessage,
	isLegacyAutomationRequestMessage,
	isTriggerMessage,
	mergeThreadMessages,
	sortThreadMessages,
	triggerReferenceFromMessage,
} from "./chat-turns";
import { applyTurnEvent, emptyTurnRuntime } from "./parts";

const now = "2026-06-08T12:00:00.000Z";

function message(overrides: Partial<ThreadMessage>): ThreadMessage {
	return threadMessageFixture<ThreadMessage>({ createdAt: now, updatedAt: now, ...overrides });
}

describe("chat turns", () => {
	test("sorts transcript messages by durable sequence, not array order", () => {
		const assistant = message({
			id: "55555555-5555-4555-8555-555555555555",
			messageSeq: 2,
			parentMessageId: "user-1",
			role: "assistant",
		});
		const user = message({
			id: "user-1",
			messageSeq: 1,
			role: "user",
		});

		expect(sortThreadMessages([assistant, user]).map((item) => item.id)).toEqual([
			"user-1",
			"55555555-5555-4555-8555-555555555555",
		]);
	});

	test("groups assistant messages under their parent user turn", () => {
		const user = message({
			content: "Hey",
			id: "user-1",
			messageSeq: 1,
			role: "user",
			turnId: "turn-1",
		});
		const assistant = message({
			content: "Hello",
			id: "assistant-1",
			messageSeq: 2,
			parentMessageId: "user-1",
			role: "assistant",
			turnId: "turn-1",
		});

		const turns = buildChatTurns([assistant, user]);

		expect(turns).toHaveLength(1);
		expect(turns[0]?.userMessage?.content).toBe("Hey");
		expect(turns[0]?.assistantMessages[0]?.content).toBe("Hello");
	});

	test("merges canonical updates by message id without duplicating optimistic rows", () => {
		const streaming = message({
			content: "",
			id: "assistant-1",
			messageSeq: 2,
			role: "assistant",
			status: "streaming",
		});
		const completed = message({
			content: "Done",
			id: "assistant-1",
			messageSeq: 2,
			role: "assistant",
			status: "complete",
		});

		expect(mergeThreadMessages([streaming], [completed])).toEqual([completed]);
	});

	test("prefers live runtime parts over message synthesis and carries activity", () => {
		const user = message({
			content: "Hi",
			id: "user-1",
			messageSeq: 1,
			role: "user",
			turnId: "turn-1",
		});
		const assistant = message({
			content: "ignored canonical text",
			id: "assistant-1",
			messageSeq: 2,
			parentMessageId: "user-1",
			role: "assistant",
			turnId: "turn-1",
		});
		let runtime = applyTurnEvent(emptyTurnRuntime(true), {
			delta: "Searching",
			kind: "text",
			messageId: "assistant-1",
		});
		runtime = applyTurnEvent(runtime, { callId: "c1", kind: "tool-started", tool: "web.search" });
		runtime = applyTurnEvent(runtime, { kind: "summary", phrase: "Reading the inbox" });

		const turns = buildChatTurns([assistant, user], { "turn-1": runtime });

		expect(turns).toHaveLength(1);
		expect(turns[0]?.parts.map((part) => part.kind)).toEqual(["text", "tool"]);
		expect(turns[0]?.activity).toEqual({ streaming: true, summary: "Reading the inbox" });
	});

	test("rebuilds a settled turn's interleaved text/tool parts from durable history", () => {
		const run = "11111111-1111-4111-8111-111111111111";
		const events: ThreadMessageStreamEvent[] = [
			{
				type: "message.delta",
				sessionId: run,
				threadId: "thread-1",
				turnId: "turn-1",
				messageId: "assistant-1",
				delta: "Let me check",
				index: 0,
			},
			{
				type: "tool.started",
				sessionId: run,
				turnId: "turn-1",
				toolCallId: "call-1",
				toolName: "web.search",
				index: 1,
			},
			{
				type: "tool.completed",
				sessionId: run,
				turnId: "turn-1",
				toolCallId: "call-1",
				status: "completed",
				index: 2,
			},
			{
				type: "message.delta",
				sessionId: run,
				threadId: "thread-1",
				turnId: "turn-1",
				messageId: "assistant-1",
				delta: "Found it",
				index: 3,
			},
			{
				type: "session.completed",
				sessionId: run,
				threadId: "thread-1",
				turnId: "turn-1",
				status: "completed",
				index: 4,
			},
		];

		const runtime = buildRuntimeFromHistory(events);

		// Tool card sits between the two text segments, and the turn is settled.
		expect(runtime["turn-1"]?.parts.map((part) => part.kind)).toEqual(["text", "tool", "text"]);
		expect(runtime["turn-1"]?.activity.streaming).toBe(false);

		// Folded through buildChatTurns it drives a past turn's full transcript.
		const user = message({
			content: "Hi",
			id: "user-1",
			messageSeq: 1,
			role: "user",
			turnId: "turn-1",
		});
		const assistant = message({
			content: "Let me checkFound it",
			id: "assistant-1",
			messageSeq: 2,
			parentMessageId: "user-1",
			role: "assistant",
			turnId: "turn-1",
		});
		const turns = buildChatTurns([assistant, user], runtime);
		expect(turns[0]?.parts.map((part) => part.kind)).toEqual(["text", "tool", "text"]);
	});

	test("synthesizes text parts from messages when no runtime exists (history)", () => {
		const user = message({
			content: "Hi",
			id: "user-1",
			messageSeq: 1,
			role: "user",
			turnId: "turn-1",
		});
		const assistant = message({
			content: "Hello there",
			id: "assistant-1",
			messageSeq: 2,
			parentMessageId: "user-1",
			role: "assistant",
			turnId: "turn-1",
		});

		const turns = buildChatTurns([assistant, user]);

		expect(turns[0]?.parts).toEqual([{ id: "assistant-1", kind: "text", text: "Hello there" }]);
		expect(turns[0]?.activity).toEqual({ streaming: false, summary: null });
	});

	test("rebuilds approval-gated tool completions as pending from durable history", () => {
		const run = "11111111-1111-4111-8111-111111111111";
		const runtime = buildRuntimeFromHistory([
			{
				type: "tool.started",
				sessionId: run,
				turnId: "turn-approval",
				toolCallId: "call-approval",
				toolName: "reminder.create",
				index: 0,
			},
			{
				type: "tool.completed",
				sessionId: run,
				turnId: "turn-approval",
				toolCallId: "call-approval",
				toolName: "reminder.create",
				status: "failed",
				output: { code: "needs_approval" },
				index: 1,
			},
		]);
		const tool = runtime["turn-approval"]?.parts[0];

		expect(tool?.kind).toBe("tool");
		expect(tool?.kind === "tool" && tool.tool.status).toBe("pending");
	});
});

describe("trigger reference messages", () => {
	const reference = {
		display: { actor: "Shopify <mailer@shopify.com>", title: "Higher conversion" },
		kind: "connector_event",
		occurredAt: "2026-06-10T12:24:31.000Z",
		source: { eventType: "gmail.message", sourceEventId: "065dce66-c130-410d-942d-5360a77778a5" },
	};

	test("parses a typed trigger reference from message metadata", () => {
		const triggerMessage = message({
			content: "A new gmail.message event triggered this run.",
			metadata: { kind: "trigger_reference", triggerReference: reference },
		});

		expect(triggerReferenceFromMessage(triggerMessage)?.display.title).toBe("Higher conversion");
		expect(isTriggerMessage(triggerMessage)).toBe(true);
		expect(isLegacyAutomationRequestMessage(triggerMessage)).toBe(false);
	});

	test("collapses legacy automation runbook messages", () => {
		const legacy = message({
			content: "Automation runbook wall of text",
			metadata: { source: "automation.session_request" },
		});

		expect(triggerReferenceFromMessage(legacy)).toBeNull();
		expect(isLegacyAutomationRequestMessage(legacy)).toBe(true);
		expect(isTriggerMessage(legacy)).toBe(true);
	});

	test("plain user messages are not trigger messages", () => {
		expect(isTriggerMessage(message({ content: "hey" }))).toBe(false);
	});
});

describe("capture prompt messages", () => {
	const CAPTURE_ID = "55555555-5555-4555-8555-555555555555";

	test("reads chip data from a meeting/note capture prompt message", () => {
		const promptMessage = message({
			content: "I just recorded a meeting. Read the recording…",
			metadata: {
				captureId: CAPTURE_ID,
				intent: "meeting",
				kind: "capture_prompt",
				source: "capture.prompt",
				title: "Launch rollout sync",
			},
			role: "user",
		});

		expect(capturePromptFromMessage(promptMessage)).toMatchObject({
			captureId: CAPTURE_ID,
			intent: "meeting",
			title: "Launch rollout sync",
		});
		// It is the user's own message — a bubble + chip, not a trigger card.
		expect(isTriggerMessage(promptMessage)).toBe(false);
	});

	test("a request transcript message carries no chip", () => {
		const transcriptMessage = message({
			content: "Draft a reply to Daniel saying we got in.",
			metadata: { captureId: CAPTURE_ID, intent: "request", source: "capture.transcript" },
			role: "user",
		});

		expect(capturePromptFromMessage(transcriptMessage)).toBeNull();
		expect(isTriggerMessage(transcriptMessage)).toBe(false);
	});

	test("a trigger reference message is not a capture prompt", () => {
		const triggerMessage = message({
			content: "A new gmail.message event triggered this run.",
			metadata: {
				kind: "trigger_reference",
				triggerReference: {
					display: { title: "x" },
					kind: "capture",
					occurredAt: "2026-06-10T12:24:31.000Z",
				},
			},
		});

		expect(capturePromptFromMessage(triggerMessage)).toBeNull();
	});
});
