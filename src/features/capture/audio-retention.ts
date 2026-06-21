import { UploadType } from "expo-file-system";

import { completeCaptureAudioUpload, requestCaptureAudioUploadUrls } from "../../lib/api";
import { appStorage } from "../../lib/storage";
import {
	captureAudioPartFile,
	discardCaptureAudio,
	readCaptureAudioManifest,
} from "./capture-audio-cache";

/** Bounded bookkeeping for on-device capture audio (capture-audio-cache.ts).
 *
 * A record exists only for captures whose realtime transcript came back
 * incomplete (a network gap or drain-ceiling truncation). The sweeper
 * (use-audio-retention-sweep.ts) uploads the cached audio so the worker can
 * recover the missing words (the "repair" re-pass), then deletes it. Records
 * expire after RETENTION_MAX_AGE_MS so audio never lingers on the device.
 */

const AUDIO_RETENTION_KEY = "unison.capture-audio-retention.v1";
const MAX_RETENTION_RECORDS = 10;

export const MAX_AUDIO_RETENTION_RETRIES = 5;
export const RETENTION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type AudioRetentionRecord = {
	captureId: string | null;
	clientCaptureId: string;
	createdAt: string;
	retryCount: number;
};

function normalizeRecord(value: unknown): AudioRetentionRecord | null {
	if (typeof value !== "object" || value === null) {
		return null;
	}

	const record = value as Partial<AudioRetentionRecord>;

	if (typeof record.clientCaptureId !== "string" || record.clientCaptureId.length === 0) {
		return null;
	}

	return {
		captureId: typeof record.captureId === "string" ? record.captureId : null,
		clientCaptureId: record.clientCaptureId,
		createdAt: typeof record.createdAt === "string" ? record.createdAt : new Date().toISOString(),
		retryCount: typeof record.retryCount === "number" ? record.retryCount : 0,
	};
}

export async function loadAudioRetention(): Promise<AudioRetentionRecord[]> {
	const raw = await appStorage.getItem(AUDIO_RETENTION_KEY);

	if (!raw) {
		return [];
	}

	try {
		const parsed = JSON.parse(raw) as unknown;

		if (!Array.isArray(parsed)) {
			return [];
		}

		return parsed
			.map(normalizeRecord)
			.filter((record): record is AudioRetentionRecord => Boolean(record));
	} catch {
		return [];
	}
}

async function persist(records: AudioRetentionRecord[]): Promise<void> {
	await appStorage.setItem(AUDIO_RETENTION_KEY, JSON.stringify(records));
}

export async function saveAudioRetention(record: AudioRetentionRecord): Promise<void> {
	const records = await loadAudioRetention();
	const next = [
		...records.filter((existing) => existing.clientCaptureId !== record.clientCaptureId),
		record,
	].slice(-MAX_RETENTION_RECORDS);

	await persist(next);
}

export async function removeAudioRetention(clientCaptureId: string): Promise<void> {
	const records = await loadAudioRetention();

	await persist(records.filter((record) => record.clientCaptureId !== clientCaptureId));
}

/** A capture that was queued offline gets its server id only when the pending
 * flush lands — patch the retention record so the sweep can resolve it. */
export async function attachAudioRetentionCaptureId(
	clientCaptureId: string,
	captureId: string,
): Promise<void> {
	const records = await loadAudioRetention();

	if (!records.some((record) => record.clientCaptureId === clientCaptureId)) {
		return;
	}

	await persist(
		records.map((record) =>
			record.clientCaptureId === clientCaptureId ? { ...record, captureId } : record,
		),
	);
}

/** Upload the cached part files to API-minted signed storage URLs, then tell
 * the API to enqueue the repair re-pass. Discards the local cache on success.
 * Returns false when there is nothing to upload (cache already gone). */
export async function uploadCaptureAudio(input: {
	captureId: string;
	clientCaptureId: string;
	token: string;
}): Promise<boolean> {
	const manifest = readCaptureAudioManifest(input.clientCaptureId);

	if (!manifest) {
		return false;
	}

	const request = {
		parts: manifest.parts,
		reason: "repair" as const,
		sampleRate: manifest.sampleRate,
	};
	const { uploads } = await requestCaptureAudioUploadUrls({
		captureId: input.captureId,
		request,
		token: input.token,
	});

	for (const target of [...uploads].sort((a, b) => a.index - b.index)) {
		const file = captureAudioPartFile(input.clientCaptureId, target.index);
		const result = await file.upload(target.url, {
			headers: {
				"content-type": "application/octet-stream",
				"x-upsert": "true",
			},
			httpMethod: "PUT",
			uploadType: UploadType.BINARY_CONTENT,
		});

		if (result.status < 200 || result.status >= 300) {
			throw new Error(result.body || `Audio part upload failed with status ${result.status}.`);
		}
	}

	await completeCaptureAudioUpload({
		captureId: input.captureId,
		request,
		token: input.token,
	});
	await discardCaptureAudio(input.clientCaptureId);

	return true;
}
