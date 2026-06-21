import type { ChatAttachmentDraft } from "./attachments";

export type ComposerSendSnapshot = {
	attachments: ChatAttachmentDraft[];
	content: string;
};

export function recoverComposerAfterFailedSend(snapshot: ComposerSendSnapshot): {
	attachments: ChatAttachmentDraft[];
	value: string;
} {
	return {
		attachments: snapshot.attachments,
		value: snapshot.content,
	};
}
