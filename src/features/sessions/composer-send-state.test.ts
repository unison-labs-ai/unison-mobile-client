import { describe, expect, test } from "bun:test";

import type { ChatAttachmentDraft } from "./attachments";
import { recoverComposerAfterFailedSend } from "./composer-send-state";

function uploadedAttachment(overrides: Partial<ChatAttachmentDraft> = {}): ChatAttachmentDraft {
	return {
		height: 768,
		localId: "local-attachment-1",
		mimeType: "image/jpeg",
		progress: 1,
		sizeBytes: 123_456,
		status: "uploaded",
		storagePath: "user/thread/image.jpg",
		uri: "file:///tmp/image.jpg",
		width: 1024,
		...overrides,
	};
}

describe("composer send state", () => {
	test("restores prompt text and uploaded attachments after a failed send", () => {
		const attachments = [uploadedAttachment()];

		expect(
			recoverComposerAfterFailedSend({
				attachments,
				content: "What is in this image?",
			}),
		).toEqual({
			attachments,
			value: "What is in this image?",
		});
	});

	test("restores image-only sends without inventing prompt text", () => {
		const attachments = [uploadedAttachment({ localId: "image-only" })];

		expect(recoverComposerAfterFailedSend({ attachments, content: "" })).toEqual({
			attachments,
			value: "",
		});
	});
});
