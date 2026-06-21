import type { AttachmentCreate } from "@unison/contracts";
import * as Crypto from "expo-crypto";
import { File, UploadType } from "expo-file-system";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import { mobileEnv } from "../../lib/env";
import type { AttachmentChoice } from "../../ui/attachment-sheet";

export const MAX_CHAT_IMAGES = 4;
const MAX_PRE_COMPRESS_BYTES = 25 * 1024 * 1024;
const MAX_POST_COMPRESS_BYTES = 10 * 1024 * 1024;
const MAX_LONG_EDGE = 2048;
const CHAT_ATTACHMENTS_BUCKET = "chat-attachments";

export type NormalizedImageAttachment = {
	height: number | null;
	mimeType: "image/jpeg";
	sizeBytes: number;
	uri: string;
	width: number | null;
};

export type ChatAttachmentDraft = NormalizedImageAttachment & {
	error?: string;
	localId: string;
	progress: number;
	status: "compressing" | "failed" | "uploaded" | "uploading";
	storagePath?: string;
};

export function createLocalAttachmentId(): string {
	return Crypto.randomUUID();
}

export function uploadedAttachmentCreate(attachment: ChatAttachmentDraft): AttachmentCreate | null {
	if (attachment.status !== "uploaded" || !attachment.storagePath) {
		return null;
	}

	return {
		height: attachment.height,
		kind: "image",
		mimeType: attachment.mimeType,
		sizeBytes: attachment.sizeBytes,
		storagePath: attachment.storagePath,
		width: attachment.width,
	};
}

async function ensurePermission(source: AttachmentChoice): Promise<void> {
	const result =
		source === "camera"
			? await ImagePicker.requestCameraPermissionsAsync()
			: await ImagePicker.requestMediaLibraryPermissionsAsync();

	if (!result.granted) {
		throw new Error(
			source === "camera"
				? "Camera permission is required to take a photo."
				: "Photo library permission is required to attach an image.",
		);
	}
}

export async function pickImages(
	source: AttachmentChoice,
	selectionLimit = MAX_CHAT_IMAGES,
): Promise<ImagePicker.ImagePickerAsset[]> {
	await ensurePermission(source);

	const result =
		source === "camera"
			? await ImagePicker.launchCameraAsync({
					exif: false,
					mediaTypes: ["images"],
					quality: 1,
				})
			: await ImagePicker.launchImageLibraryAsync({
					allowsMultipleSelection: selectionLimit > 1,
					exif: false,
					mediaTypes: ["images"],
					quality: 1,
					selectionLimit,
				});

	return result.canceled ? [] : result.assets.slice(0, selectionLimit);
}

function positiveDimension(value: number): number | null {
	return Number.isFinite(value) && value > 0 ? Math.round(value) : null;
}

function resizeAction(width: number, height: number): ImageManipulator.Action[] {
	if (width <= 0 || height <= 0 || Math.max(width, height) <= MAX_LONG_EDGE) {
		return [];
	}

	return width >= height
		? [{ resize: { width: MAX_LONG_EDGE } }]
		: [{ resize: { height: MAX_LONG_EDGE } }];
}

function fileSize(uri: string): number {
	return new File(uri).size;
}

export async function normalizeImage(
	asset: ImagePicker.ImagePickerAsset,
): Promise<NormalizedImageAttachment> {
	const originalSize = asset.fileSize ?? fileSize(asset.uri);

	if (originalSize > MAX_PRE_COMPRESS_BYTES) {
		throw new Error("Choose an image smaller than 25MB.");
	}

	const result = await ImageManipulator.manipulateAsync(
		asset.uri,
		resizeAction(asset.width, asset.height),
		{
			compress: 0.8,
			format: ImageManipulator.SaveFormat.JPEG,
		},
	);
	const sizeBytes = fileSize(result.uri);

	if (sizeBytes > MAX_POST_COMPRESS_BYTES) {
		throw new Error("The compressed image is still larger than 10MB.");
	}

	return {
		height: positiveDimension(result.height),
		mimeType: "image/jpeg",
		sizeBytes,
		uri: result.uri,
		width: positiveDimension(result.width),
	};
}

function storageObjectUrl(storagePath: string): string {
	const baseUrl = mobileEnv.supabaseUrl.replace(/\/+$/, "");

	if (!baseUrl) {
		throw new Error("EXPO_PUBLIC_SUPABASE_URL is required for image uploads.");
	}

	const encodedPath = storagePath.split("/").map(encodeURIComponent).join("/");

	return `${baseUrl}/storage/v1/object/${CHAT_ATTACHMENTS_BUCKET}/${encodedPath}`;
}

function storageHeaders(accessToken: string, contentType?: string): Record<string, string> {
	return {
		...(mobileEnv.supabasePublishableKey ? { apikey: mobileEnv.supabasePublishableKey } : {}),
		authorization: `Bearer ${accessToken}`,
		...(contentType ? { "content-type": contentType } : {}),
	};
}

export async function uploadToStorage(
	attachment: NormalizedImageAttachment,
	input: {
		accessToken: string;
		onProgress?: (progress: number) => void;
		threadId: string;
		userId: string;
	},
): Promise<string> {
	const storagePath = `${input.userId}/${input.threadId}/${Crypto.randomUUID()}.jpg`;
	const result = await new File(attachment.uri).upload(storageObjectUrl(storagePath), {
		headers: {
			...storageHeaders(input.accessToken, "image/jpeg"),
			"x-upsert": "false",
		},
		httpMethod: "POST",
		mimeType: "image/jpeg",
		onProgress(progress) {
			if (progress.totalBytes > 0) {
				input.onProgress?.(progress.bytesSent / progress.totalBytes);
			}
		},
		uploadType: UploadType.BINARY_CONTENT,
	});

	if (result.status < 200 || result.status >= 300) {
		throw new Error(result.body || `Image upload failed with status ${result.status}.`);
	}

	input.onProgress?.(1);

	return storagePath;
}

export async function deleteStorageObject(input: {
	accessToken: string;
	storagePath: string;
}): Promise<void> {
	const response = await fetch(storageObjectUrl(input.storagePath), {
		headers: storageHeaders(input.accessToken),
		method: "DELETE",
	});

	if (!response.ok) {
		throw new Error(`Image cleanup failed with status ${response.status}.`);
	}
}
