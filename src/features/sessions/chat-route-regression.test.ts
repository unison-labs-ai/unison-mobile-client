// catalog: CLI-008
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

function readNeighbor(path: string): string {
	return readFileSync(new URL(path, import.meta.url), "utf8");
}

describe("session route regression guards", () => {
	test("the session sheet is the one composer — drafts admit in place, no route swap", () => {
		const chat = readNeighbor("./chat-screen.tsx");

		expect(chat).toContain("sessionId: routeSessionId");
		expect(chat).toContain("admitThreadMessage");
		expect(chat).toContain('NEW_SESSION_SEGMENT = "new"');
		expect(chat).toContain("router.setParams({ sessionId: turn.thread.id })");
		expect(chat).not.toContain("router.replace(`/sessions/");
		// The route literal, not the ui/composer import path.
		expect(chat).not.toContain('/compose"');
	});

	test("seeds prefill the draft and are never auto-sent", () => {
		const chat = readNeighbor("./chat-screen.tsx");

		expect(chat).toContain("draft ?? seed");
		expect(chat).not.toContain("Auto-send the seed question");
		expect(chat).not.toContain("autoSentRef");
		expect(chat).not.toContain("autoAttachRef");
	});

	test("every session presents as the bottom sheet — pinned on the route, not the caller", () => {
		const layout = readNeighbor("../../../app/(app)/_layout.tsx");

		expect(layout).toContain('name="sessions/[sessionId]"');
		expect(layout).toContain('presentation: "fullScreenModal"');
		expect(layout).toContain('animation: "slide_from_bottom"');
		expect(layout).not.toContain('name="compose"');
	});

	test("legacy /chat deep links forward to /sessions (push payload compat)", () => {
		const shim = readNeighbor("../../../app/(app)/chat/[threadId].tsx");

		expect(shim).toContain('pathname: "/sessions/[sessionId]"');
		expect(shim).not.toContain('/compose"');
	});

	test("chat screen relies on global app events instead of per-chat SSE ownership", () => {
		const chat = readNeighbor("./chat-screen.tsx");

		expect(chat).toContain("useGlobalEvents");
		expect(chat).not.toContain("streamThreadEvents");
	});

	test("thread.updated events update the active chat thread", () => {
		const chat = readNeighbor("./chat-screen.tsx");

		expect(chat).toContain('event.type === "thread.created" || event.type === "thread.updated"');
		expect(chat).toContain("const nextThread = appEventThread(event)");
		expect(chat).toContain("setThread(nextThread)");
	});

	test("live message deltas preserve provider whitespace", () => {
		const chat = readNeighbor("./chat-screen.tsx");

		expect(chat).toContain("function payloadRawString");
		expect(chat).toContain('const delta = payloadRawString(event.payload, "delta")');
		expect(chat).not.toContain('const delta = payloadString(event.payload, "delta")');
	});

	test("visible generation state clears before run finalization", () => {
		const chat = readNeighbor("./chat-screen.tsx");

		expect(chat).toContain("visibleGenerationActive");
		expect(chat).toContain('event.type === "message.text.completed"');
		expect(chat).toContain("busy={visibleGenerationActive}");
	});

	test("queued ghosts stay muted and do not show a sending status", () => {
		const chat = readNeighbor("./chat-screen.tsx");

		expect(chat).toContain("queuedMessages");
		expect(chat).toContain("queueSendingRef");
		expect(chat).toContain("isQueuedMessageLocked");
		expect(chat).not.toContain("queueFlushTokenRef");
		expect(chat).not.toContain("retryScheduled");
		expect(chat).not.toContain("waitingForQueuedLiveTurnRef");
		expect(chat).not.toContain("Sending...");
	});
});
