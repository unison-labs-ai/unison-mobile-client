// catalog: CLI-001
import { describe, expect, test } from "bun:test";

import {
	applyTurnEvent,
	emptyTurnRuntime,
	isVisibleTextStreaming,
	type TurnEvent,
	type TurnRuntime,
} from "./parts";

function replay(events: TurnEvent[], start: TurnRuntime = emptyTurnRuntime(true)): TurnRuntime {
	return events.reduce(applyTurnEvent, start);
}

describe("applyTurnEvent — chronological interleave", () => {
	test("splits one assistant message into text segments around a tool", () => {
		// The Town.com flow: text → tool → text, all on one underlying message.
		const runtime = replay([
			{ delta: "I'll search ", kind: "text", messageId: "m1" },
			{ delta: "first.", kind: "text", messageId: "m1" },
			{ kind: "text-completed" },
			{ callId: "c1", input: { query: "attio" }, kind: "tool-started", tool: "web.search" },
			{
				callId: "c1",
				kind: "tool-completed",
				output: { results: [{ title: "A" }] },
				status: "completed",
			},
			{ delta: "Found it.", kind: "text", messageId: "m1" },
		]);

		expect(runtime.parts.map((part) => part.kind)).toEqual(["text", "tool", "text"]);

		const [first, tool, last] = runtime.parts;
		expect(first.kind === "text" && first.text).toBe("I'll search first.");
		expect(last.kind === "text" && last.text).toBe("Found it.");
		expect(tool.kind === "tool" && tool.tool.status).toBe("completed");
		expect(tool.kind === "tool" && tool.tool.tool).toBe("web.search");
	});

	test("a tool seals the open text part even without an explicit text-completed", () => {
		const runtime = replay([
			{ delta: "Working", kind: "text", messageId: "m1" },
			{ callId: "c1", kind: "tool-started", tool: "web.search" },
			{ delta: "Done", kind: "text", messageId: "m1" },
		]);

		expect(runtime.parts.map((part) => part.kind)).toEqual(["text", "tool", "text"]);
	});

	test("consecutive deltas accumulate into a single text part", () => {
		const runtime = replay([
			{ delta: "a", kind: "text", messageId: "m1" },
			{ delta: "b", kind: "text", messageId: "m1" },
			{ delta: "c", kind: "text", messageId: "m1" },
		]);

		expect(runtime.parts).toHaveLength(1);
		expect(runtime.parts[0].kind === "text" && runtime.parts[0].text).toBe("abc");
	});

	test("tool-completed updates the matching running tool in place", () => {
		const runtime = replay([
			{ callId: "c1", kind: "tool-started", tool: "web.search" },
			{ callId: "c1", kind: "tool-completed", output: { results: [1, 2] }, status: "completed" },
		]);

		expect(runtime.parts).toHaveLength(1);
		const tool = runtime.parts[0];
		expect(tool.kind === "tool" && tool.tool.status).toBe("completed");
		expect(tool.kind === "tool" && (tool.tool.output?.results as unknown[]).length).toBe(2);
	});

	test("a failed tool maps to error status and carries errorText", () => {
		const runtime = replay([
			{ callId: "c1", kind: "tool-started", tool: "web.search" },
			{ callId: "c1", errorText: "boom", kind: "tool-completed", status: "error" },
		]);

		const tool = runtime.parts[0];
		expect(tool.kind === "tool" && tool.tool.status).toBe("error");
		expect(tool.kind === "tool" && tool.tool.errorText).toBe("boom");
	});

	test("a pending approval stays pending instead of becoming an error", () => {
		const runtime = replay([
			{ callId: "c1", kind: "tool-started", tool: "reminder.create" },
			{
				callId: "c1",
				kind: "tool-completed",
				output: { code: "needs_approval" },
				status: "pending",
			},
		]);

		const tool = runtime.parts[0];
		expect(tool.kind === "tool" && tool.tool.status).toBe("pending");
		expect(tool.kind === "tool" && tool.tool.output?.code).toBe("needs_approval");
	});

	test("tool-completed without a start synthesizes a part (replay gap)", () => {
		const runtime = replay([
			{ callId: "c9", kind: "tool-completed", status: "completed", tool: "web.search" },
		]);

		expect(runtime.parts).toHaveLength(1);
		expect(runtime.parts[0].kind === "tool" && runtime.parts[0].tool.tool).toBe("web.search");
	});
});

describe("applyTurnEvent — activity overlay", () => {
	test("summary sets the phrase; completion clears it (ephemeral)", () => {
		let runtime = replay([{ kind: "summary", phrase: "Reading the inbox" }]);
		expect(runtime.activity).toEqual({ streaming: true, summary: "Reading the inbox" });

		runtime = applyTurnEvent(runtime, { kind: "streaming", streaming: false });
		expect(runtime.activity).toEqual({ streaming: false, summary: null });
	});
});

describe("isVisibleTextStreaming — activity line visibility", () => {
	test("false before any text: the reasoning snippet may show", () => {
		expect(isVisibleTextStreaming(emptyTurnRuntime(true))).toBe(false);
		expect(isVisibleTextStreaming(replay([{ kind: "summary", phrase: "Reading the inbox" }]))).toBe(
			false,
		);
	});

	test("true while user-facing deltas stream: the snippet hides", () => {
		const runtime = replay([
			{ kind: "summary", phrase: "Planning" },
			{ delta: "Here is", kind: "text", messageId: "m1" },
		]);
		expect(isVisibleTextStreaming(runtime)).toBe(true);
	});

	test("false again once a tool seals the text segment", () => {
		const runtime = replay([
			{ delta: "Let me look.", kind: "text", messageId: "m1" },
			{ callId: "c1", kind: "tool-started", tool: "web.search" },
		]);
		expect(isVisibleTextStreaming(runtime)).toBe(false);
	});

	test("false after text-completed and after the turn ends", () => {
		const sealed = replay([
			{ delta: "Done.", kind: "text", messageId: "m1" },
			{ kind: "text-completed" },
		]);
		expect(isVisibleTextStreaming(sealed)).toBe(false);

		const ended = applyTurnEvent(replay([{ delta: "Done.", kind: "text", messageId: "m1" }]), {
			kind: "streaming",
			streaming: false,
		});
		expect(isVisibleTextStreaming(ended)).toBe(false);
	});
});

describe("applyTurnEvent — seed-text fallback", () => {
	test("appends final content only when no text part exists", () => {
		const seeded = applyTurnEvent(emptyTurnRuntime(true), {
			content: "Final answer.",
			kind: "seed-text",
			messageId: "m1",
		});
		expect(seeded.parts).toHaveLength(1);
		expect(seeded.parts[0].kind === "text" && seeded.parts[0].text).toBe("Final answer.");
	});

	test("does nothing when deltas already produced a text part", () => {
		const runtime = replay([{ delta: "Hi", kind: "text", messageId: "m1" }]);
		const seeded = applyTurnEvent(runtime, {
			content: "Hi",
			kind: "seed-text",
			messageId: "m1",
		});
		expect(seeded.parts).toHaveLength(1);
		expect(seeded.parts[0].kind === "text" && seeded.parts[0].text).toBe("Hi");
	});
});
