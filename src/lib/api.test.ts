// catalog: CLI-006
import { describe, expect, test } from "bun:test";

import type { AppEvent } from "@unison/contracts";
import { installFetchMock } from "@unison/testkit/http";

import { streamAppEvents } from "./api";

const AGGREGATE_ID = "00000000-0000-4000-8000-000000000001";
const CREATED_AT = "2026-06-11T00:00:00.000Z";

function sseBlock(payload: unknown): string {
	return `data: ${JSON.stringify(payload)}\n\n`;
}

function appEvent(type: string, seq: number, payload: Record<string, unknown> = {}): unknown {
	return {
		aggregateId: AGGREGATE_ID,
		aggregateSeq: seq,
		aggregateType: "thread",
		createdAt: CREATED_AT,
		payload,
		seq,
		type,
	};
}

describe("mobile app-event SSE decoder", () => {
	test("skips unknown event types and continues with later known events", async () => {
		const fetchMock = installFetchMock({
			fallthrough: "error",
			routes: [
				{
					match: { hostname: "localhost", pathname: "/v1/events" },
					reply: () =>
						new Response(
							[
								sseBlock(appEvent("future.additive.event", 1)),
								sseBlock(appEvent("message.delta", 2, { delta: "still live" })),
							].join(""),
							{ headers: { "content-type": "text/event-stream" }, status: 200 },
						),
				},
			],
		});
		const events: AppEvent[] = [];

		try {
			await streamAppEvents({
				onEvent: (event) => events.push(event),
				token: "test-token",
			});
		} finally {
			fetchMock.restore();
		}

		expect(events.map((event) => event.type)).toEqual(["message.delta"]);
		expect(events[0]?.payload).toEqual({ delta: "still live" });
	});

	test("throws on malformed known event types", async () => {
		const fetchMock = installFetchMock({
			fallthrough: "error",
			routes: [
				{
					match: { hostname: "localhost", pathname: "/v1/events" },
					reply: () =>
						new Response(sseBlock({ type: "message.delta" }), {
							headers: { "content-type": "text/event-stream" },
							status: 200,
						}),
				},
			],
		});

		try {
			await expect(
				streamAppEvents({
					onEvent: () => {
						throw new Error("Unexpected event.");
					},
					token: "test-token",
				}),
			).rejects.toThrow();
		} finally {
			fetchMock.restore();
		}
	});
});
