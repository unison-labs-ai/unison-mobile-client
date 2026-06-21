// The ordered Part[] turn model (adopted from OpenCode, laid out like Town.com).
//
// An assistant turn is a single chronologically-ordered list of parts — `text`
// or `tool` — so user-facing text and tool cards interleave exactly where they
// happened, with no sort step. Reasoning is deliberately NOT a part: it is a
// transient turn-level overlay (`activity`) that shows only the latest summary
// phrase and vanishes when the turn ends.
//
// See docs/plans/runtime-reasoning-and-tool-rendering.md §2.

export type ToolStatus = "pending" | "running" | "completed" | "error";

export type ToolPart = {
	callId: string;
	tool: string; // e.g. "web.search", "email.draft.create"
	status: ToolStatus;
	input?: Record<string, unknown>;
	output?: Record<string, unknown>;
	outputTruncated?: boolean;
	errorText?: string;
};

export type AssistantPart =
	| { id: string; kind: "text"; text: string }
	| { id: string; kind: "tool"; tool: ToolPart };

export type TurnActivity = {
	// Latest reasoning summary phrase (null → fall back to tool label / "Thinking").
	summary: string | null;
	// Turn still working — drives the bottom shimmer line. Cleared on completion.
	streaming: boolean;
};

export type TurnRuntime = {
	activity: TurnActivity;
	parts: AssistantPart[];
	// Whether the trailing text part is sealed — a tool ran (or text completed)
	// since it started, so the next delta opens a fresh text part. This is what
	// splits one underlying assistant message into chronological text segments
	// around tool cards.
	textSealed: boolean;
};

export function emptyTurnRuntime(streaming = false): TurnRuntime {
	return { activity: { streaming, summary: null }, parts: [], textSealed: false };
}

// True while user-facing text is actively streaming in (the trailing text part
// is open and growing). The activity summary line hides during this — the
// reasoning snippet should only show while the agent is producing reasoning
// tokens or running tools, never alongside visible text.
export function isVisibleTextStreaming(runtime: TurnRuntime): boolean {
	const last = runtime.parts[runtime.parts.length - 1];

	return (
		runtime.activity.streaming &&
		!runtime.textSealed &&
		last !== undefined &&
		last.kind === "text" &&
		last.text.length > 0
	);
}

export type TurnEvent =
	| { delta: string; kind: "text"; messageId: string }
	| { kind: "text-completed" }
	| { callId: string; input?: Record<string, unknown>; kind: "tool-started"; tool: string }
	| {
			callId: string;
			errorText?: string;
			kind: "tool-completed";
			output?: Record<string, unknown>;
			outputTruncated?: boolean;
			status: "completed" | "error" | "pending";
			tool?: string;
	  }
	| { kind: "summary"; phrase: string }
	| { kind: "streaming"; streaming: boolean }
	// Fallback used on message.completed when deltas were missed (late join /
	// replay gap): append the final content as a trailing text part if none exist.
	| { content: string; kind: "seed-text"; messageId: string };

export function applyTurnEvent(runtime: TurnRuntime, event: TurnEvent): TurnRuntime {
	switch (event.kind) {
		case "text": {
			const parts = runtime.parts.slice();
			const last = parts[parts.length - 1];

			if (last && last.kind === "text" && !runtime.textSealed) {
				parts[parts.length - 1] = { ...last, text: last.text + event.delta };
			} else {
				parts.push({
					id: `${event.messageId}:${parts.length}`,
					kind: "text",
					text: event.delta,
				});
			}

			return {
				...runtime,
				activity: { ...runtime.activity, streaming: true },
				parts,
				textSealed: false,
			};
		}
		case "text-completed":
			return { ...runtime, textSealed: true };
		case "tool-started": {
			const parts = runtime.parts.slice();
			const toolPart: AssistantPart = {
				id: `tool:${event.callId}`,
				kind: "tool",
				tool: { callId: event.callId, input: event.input, status: "running", tool: event.tool },
			};
			const existing = parts.findIndex(
				(part) => part.kind === "tool" && part.tool.callId === event.callId,
			);

			if (existing >= 0) {
				parts[existing] = toolPart;
			} else {
				parts.push(toolPart);
			}

			// Seal text so the next delta opens a fresh segment after this tool.
			return {
				...runtime,
				activity: { ...runtime.activity, streaming: true },
				parts,
				textSealed: true,
			};
		}
		case "tool-completed": {
			let matched = false;
			const parts = runtime.parts.map((part) => {
				if (part.kind !== "tool" || part.tool.callId !== event.callId) {
					return part;
				}

				matched = true;
				return {
					...part,
					tool: {
						...part.tool,
						errorText: event.errorText ?? part.tool.errorText,
						output: event.output ?? part.tool.output,
						outputTruncated: event.outputTruncated ?? part.tool.outputTruncated,
						status: event.status,
						tool: event.tool ?? part.tool.tool,
					},
				};
			});

			// Completion without a preceding start (replay gap): synthesize a part.
			if (!matched && event.tool) {
				parts.push({
					id: `tool:${event.callId}`,
					kind: "tool",
					tool: {
						callId: event.callId,
						errorText: event.errorText,
						output: event.output,
						outputTruncated: event.outputTruncated,
						status: event.status,
						tool: event.tool,
					},
				});
			}

			return { ...runtime, parts };
		}
		case "summary":
			return { ...runtime, activity: { ...runtime.activity, summary: event.phrase } };
		case "streaming":
			return {
				...runtime,
				activity: {
					// The line vanishes on completion — drop the phrase so nothing
					// lingers (decision #2: no reasoning trace after the turn ends).
					streaming: event.streaming,
					summary: event.streaming ? runtime.activity.summary : null,
				},
			};
		case "seed-text": {
			if (event.content.length === 0 || runtime.parts.some((part) => part.kind === "text")) {
				return runtime;
			}

			return {
				...runtime,
				parts: [
					...runtime.parts,
					{ id: `${event.messageId}:${runtime.parts.length}`, kind: "text", text: event.content },
				],
			};
		}
		default: {
			const exhaustive: never = event;
			return exhaustive;
		}
	}
}
