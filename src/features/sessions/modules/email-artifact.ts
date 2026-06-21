// Shared helpers for the mobile email module — the payload/field plumbing that
// mirrors clients/web email-module.tsx so a draft behaves the same on both
// clients. Email fields are kept as comma-joined strings (the recipient field's
// editing unit); splitList turns them back into the string[] the PATCH wants.

import type { SessionArtifact } from "@unison/contracts";

import type { ToolPart } from "../parts";

export interface EmailFields {
	bcc: string;
	body: string;
	cc: string;
	subject: string;
	to: string;
}

function asRecord(value: unknown): Record<string, unknown> {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

function str(record: Record<string, unknown>, key: string): string | null {
	const value = record[key];
	return typeof value === "string" ? value : null;
}

function strList(record: Record<string, unknown>, key: string): string[] {
	const value = record[key];
	if (Array.isArray(value)) {
		return value.filter((entry): entry is string => typeof entry === "string");
	}
	return typeof value === "string" && value.length > 0 ? [value] : [];
}

export function fieldsFromArtifact(artifact: SessionArtifact): EmailFields {
	const payload = asRecord(artifact.payload);
	return {
		bcc: strList(payload, "bcc").join(", "),
		body: str(payload, "body") ?? "",
		cc: strList(payload, "cc").join(", "),
		subject: str(payload, "subject") ?? "",
		to: str(payload, "to") ?? "",
	};
}

export function isSent(artifact: SessionArtifact): boolean {
	return artifact.status === "superseded" || str(asRecord(artifact.payload), "state") === "sent";
}

/** Comma-joined recipient string → trimmed list for the PATCH body. */
export function splitList(value: string): string[] {
	return value
		.split(",")
		.map((entry) => entry.trim())
		.filter((entry) => entry.length > 0);
}

/** Stable signature of the editable fields — autosave skips when unchanged. */
export function serializeFields(fields: EmailFields): string {
	return JSON.stringify([fields.to, fields.cc, fields.bcc, fields.subject, fields.body]);
}

/**
 * The durable artifact id a draft tool produced — same resolution as the web
 * module registry: an update carries it on the input (`draftId`), a create on
 * the output (`draft.id` / `artifact.id`). Null while the tool is still running.
 */
export function resolveArtifactId(tool: ToolPart): string | null {
	const input = asRecord(tool.input);
	const output = asRecord(tool.output);
	return (
		str(input, "draftId") ??
		str(asRecord(output.draft), "id") ??
		str(asRecord(output.artifact), "id") ??
		null
	);
}

/** Prefilled Gmail compose URL — the "send it in Gmail instead" escape hatch. */
export function gmailComposeUrl(fields: EmailFields): string {
	const params: string[] = ["view=cm", "fs=1", `su=${encodeURIComponent(fields.subject)}`];
	if (fields.to) params.push(`to=${encodeURIComponent(fields.to)}`);
	if (fields.cc) params.push(`cc=${encodeURIComponent(fields.cc)}`);
	if (fields.bcc) params.push(`bcc=${encodeURIComponent(fields.bcc)}`);
	if (fields.body) params.push(`body=${encodeURIComponent(fields.body)}`);
	return `https://mail.google.com/mail/?${params.join("&")}`;
}
