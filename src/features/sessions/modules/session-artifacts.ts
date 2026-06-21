import type { ChatTurn } from "../chat-turns";
import type { ToolPart } from "../parts";

// The artifacts present in a session — the agent's email drafts, the documents
// it worked on, and the recording transcript (when this is a capture session).
// Derived from the transcript's tool calls (the same projection the web modules
// panel does), so the artifacts sheet lists exactly what's in this chat. Each
// entry opens its own viewer (email sheet / document sheet / transcript drawer).

export type SessionArtifactKind = "automation" | "document" | "email" | "transcript";

export interface SessionArtifactEntry {
	/** artifactId | documentId | captureId — the id its viewer opens by. */
	id: string;
	kind: SessionArtifactKind;
	title: string;
}

const EMAIL_TOOLS = new Set(["email.draft.create", "email.draft.update"]);
const DOCUMENT_TOOLS = new Set(["document.create", "document.edit", "document.update"]);
const AUTOMATION_TOOLS = new Set(["automation.create", "automation.update"]);

function asRecord(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

function str(record: Record<string, unknown>, key: string): string | null {
	const value = record[key];
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

// Same id resolution as the web module registry: an update carries the id on its
// input, a create learns it from the output once the tool completes.
function emailArtifactId(tool: ToolPart): string | null {
	const input = asRecord(tool.input);
	const output = asRecord(tool.output);
	return (
		str(input, "draftId") ??
		str(asRecord(output.draft), "id") ??
		str(asRecord(output.artifact), "id") ??
		null
	);
}

function documentId(tool: ToolPart): string | null {
	const input = asRecord(tool.input);
	const output = asRecord(tool.output);
	return str(output, "documentId") ?? str(input, "documentId");
}

function emailTitle(tool: ToolPart): string {
	const input = asRecord(tool.input);
	const output = asRecord(tool.output);
	return str(asRecord(output.draft), "subject") ?? str(input, "subject") ?? "Email draft";
}

function documentTitle(tool: ToolPart): string {
	const input = asRecord(tool.input);
	const output = asRecord(tool.output);
	return str(output, "title") ?? str(input, "title") ?? "Untitled document";
}

function automationArtifactId(tool: ToolPart): string | null {
	const input = asRecord(tool.input);
	const output = asRecord(tool.output);
	return str(asRecord(output.automation), "id") ?? str(input, "automationId");
}

function automationTitle(tool: ToolPart): string {
	const input = asRecord(tool.input);
	const output = asRecord(tool.output);
	return (
		str(asRecord(output.automation), "name") ?? str(asRecord(input.fields), "name") ?? "Automation"
	);
}

export function sessionArtifactsFromTurns(
	turns: ChatTurn[],
	capture: { id: string; title: string } | null,
): SessionArtifactEntry[] {
	const byId = new Map<string, SessionArtifactEntry>();
	const order: string[] = [];

	const upsert = (entry: SessionArtifactEntry) => {
		if (!byId.has(entry.id)) {
			order.push(entry.id);
		}
		byId.set(entry.id, entry);
	};

	for (const turn of turns) {
		for (const part of turn.parts) {
			if (part.kind !== "tool") {
				continue;
			}

			const tool = part.tool;

			if (EMAIL_TOOLS.has(tool.tool)) {
				const id = emailArtifactId(tool);
				if (id) {
					upsert({ id, kind: "email", title: emailTitle(tool) });
				}
			} else if (DOCUMENT_TOOLS.has(tool.tool)) {
				const id = documentId(tool);
				if (id) {
					upsert({ id, kind: "document", title: documentTitle(tool) });
				}
			} else if (AUTOMATION_TOOLS.has(tool.tool)) {
				const id = automationArtifactId(tool);
				if (id) {
					upsert({ id, kind: "automation", title: automationTitle(tool) });
				}
			}
		}
	}

	const entries = order
		.map((id) => byId.get(id))
		.filter((entry): entry is SessionArtifactEntry => Boolean(entry));

	// The recording is the session's origin, so it leads the list.
	return capture
		? [{ id: capture.id, kind: "transcript", title: capture.title || "Recording" }, ...entries]
		: entries;
}
