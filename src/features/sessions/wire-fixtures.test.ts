// catalog: CLI-006, CLI-007
import { describe, expect, test } from "bun:test";

import {
	type WireExpectedProjection,
	type WireStreamEvent,
	wireExpectedProjection,
	wireStreamFixture,
} from "@unison/testkit/fixtures/wire";

import { applyTurnEvent, emptyTurnRuntime, type TurnEvent, type TurnRuntime } from "./parts";

/**
 * The shared golden wire fixtures driven through the mobile reducer (CLI-006):
 * the SAME committed files the web suite and the API suite consume. The wire
 * cannot change shape without a reviewable fixture diff that both clients see.
 *
 * The wire→TurnEvent mapping below mirrors the chat screen's switch
 * (chat-screen.tsx; its semantics are source-pinned by CLI-008) — parts.ts is
 * the reducer under test.
 */

function statusForToolCompleted(event: WireStreamEvent): "completed" | "error" | "pending" {
	if (event.status !== "failed") {
		return "completed";
	}
	const output = event.output;
	return output &&
		typeof output === "object" &&
		!Array.isArray(output) &&
		(output as Record<string, unknown>).code === "needs_approval"
		? "pending"
		: "error";
}

function toTurnEvent(event: WireStreamEvent): TurnEvent | null {
	switch (event.type) {
		case "message.delta":
			return {
				delta: event.delta as string,
				kind: "text",
				messageId: event.messageId as string,
			};
		case "message.text.completed":
			return { kind: "text-completed" };
		case "tool.started":
			return {
				callId: event.toolCallId as string,
				input: event.input as Record<string, unknown> | undefined,
				kind: "tool-started",
				tool: event.toolName as string,
			};
		case "tool.completed":
			return {
				callId: event.toolCallId as string,
				kind: "tool-completed",
				output: event.output as Record<string, unknown> | undefined,
				outputTruncated: event.outputTruncated === true,
				status: statusForToolCompleted(event),
				tool: event.toolName as string | undefined,
			};
		case "reasoning.summary":
			return { kind: "summary", phrase: event.phrase as string };
		case "message.completed": {
			const message = event.message as { content: string; id: string };

			return { content: message.content, kind: "seed-text", messageId: message.id };
		}
		case "session.completed":
			return { kind: "streaming", streaming: false };
		default:
			// Unknown kinds are ignored — additive wire evolution must not break
			// older clients (the forward-compat case below pins this).
			return null;
	}
}

function reduce(events: WireStreamEvent[]): TurnRuntime {
	return events.reduce((runtime, event) => {
		const turnEvent = toTurnEvent(event);

		return turnEvent ? applyTurnEvent(runtime, turnEvent) : runtime;
	}, emptyTurnRuntime(true));
}

function project(runtime: TurnRuntime): WireExpectedProjection["parts"] {
	return runtime.parts.map((part) =>
		part.kind === "text"
			? { kind: "text" as const, text: part.text }
			: {
					kind: "tool" as const,
					output: part.tool.output ?? {},
					status: part.tool.status,
					tool: part.tool.tool,
				},
	);
}

describe("shared wire fixtures through the mobile reducer (CLI-006)", () => {
	test("the full turn renders the shared expected projection", () => {
		const events = wireStreamFixture("full-turn");
		const expected = wireExpectedProjection("full-turn");
		const runtime = reduce(events);

		expect(project(runtime)).toEqual(expected.parts);
		// The reasoning phrase showed during the turn and vanished at completion.
		const beforeTerminal = reduce(events.filter((event) => event.type !== "session.completed"));

		expect(beforeTerminal.activity.summary).toBe(expected.summaryPhraseDuringTurn);
		expect(runtime.activity).toEqual({ streaming: false, summary: null });
	});

	test("the failed turn keeps the partial text and never fabricates completion", () => {
		const runtime = reduce(wireStreamFixture("failed-turn"));

		expect(project(runtime)).toEqual([{ kind: "text", text: "Let me check" }]);
	});

	test("unknown and not-yet-built kinds are tolerated (forward compatibility)", () => {
		const runtime = reduce(wireStreamFixture("forward-compat"));

		expect(project(runtime)).toEqual([{ kind: "text", text: "Working on it." }]);
		expect(runtime.activity.streaming).toBe(false);
	});
});

describe("reducer determinism (CLI-007)", () => {
	test("replaying the same log twice yields an identical Part[] model", () => {
		for (const name of ["full-turn", "failed-turn", "forward-compat"] as const) {
			const first = reduce(wireStreamFixture(name));
			const second = reduce(wireStreamFixture(name));

			expect(JSON.stringify(second)).toBe(JSON.stringify(first));
		}
	});

	test("a duplicated tool.started (reconnect overlap) collapses to one card", () => {
		const events = wireStreamFixture("full-turn");
		const started = events.find((event) => event.type === "tool.started");

		if (!started) {
			throw new Error("fixture must contain tool.started");
		}

		const withDuplicate = [started, ...events];
		const runtime = reduce(withDuplicate);

		expect(runtime.parts.filter((part) => part.kind === "tool")).toHaveLength(1);
	});
});
