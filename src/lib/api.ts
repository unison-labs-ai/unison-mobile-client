import { emitSseBlocks, flushSseBuffer } from "@unison/client-core";
import {
	type AgentAccountPolicyResponse,
	type AgentAccountPolicyUpdateRequest,
	type AgentToolApproval,
	type AgentToolApprovalDecisionRequest,
	type AgentToolApprovalStatus,
	type AgentToolPermission,
	type AgentToolPermissionUpdateRequest,
	type AppEvent,
	type ArtifactUpdateRequest,
	type AutomationAccountScopeUpdateRequest,
	type AutomationActionResponse,
	type AutomationCreateRequest,
	type AutomationDetailResponse,
	type AutomationDryRunRequest,
	type AutomationDryRunResponse,
	type AutomationExportResponse,
	type AutomationImportRequest,
	type AutomationInvocation,
	type AutomationMemoryPatchRequest,
	type AutomationMemoryResponse,
	type AutomationPromptPreviewResponse,
	type AutomationRunDetailResponse,
	type AutomationSettingsUpdateRequest,
	type AutomationTemplate,
	type AutomationToolsUpdateRequest,
	type AutomationTriggerCreateRequest,
	type AutomationTriggerUpdateRequest,
	type AutomationUpdateRequest,
	type AutomationWebhookActionResponse,
	type AutomationWebhookUpdateRequest,
	type AutomationWithRelations,
	agentAccountPolicyResponseSchema,
	agentToolApprovalActionResponseSchema,
	agentToolApprovalListResponseSchema,
	agentToolPermissionActionResponseSchema,
	agentToolPermissionListResponseSchema,
	appEventSchema,
	automationActionResponseSchema,
	automationDetailResponseSchema,
	automationDryRunResponseSchema,
	automationExportResponseSchema,
	automationInvocationListResponseSchema,
	automationListResponseSchema,
	automationMemoryResponseSchema,
	automationPromptPreviewResponseSchema,
	automationRunDetailResponseSchema,
	automationRunNowResponseSchema,
	automationTemplateListResponseSchema,
	automationWebhookActionResponseSchema,
	type BootstrapResponse,
	bootstrapResponseSchema,
	type Capture,
	type CaptureAudioStartRequest,
	type CaptureAudioUploadCompleteRequest,
	type CaptureAudioUploadCompleteResponse,
	type CaptureAudioUploadUrlRequest,
	type CaptureAudioUploadUrlResponse,
	type CaptureTranscriptRequest,
	type CaptureTranscriptResponse,
	type Connection,
	type ConnectionConnectResponse,
	type ConnectionDisconnectResponse,
	type ConnectionProvider,
	captureAudioStartResponseSchema,
	captureAudioUploadCompleteResponseSchema,
	captureAudioUploadUrlResponseSchema,
	captureDetailResponseSchema,
	captureListResponseSchema,
	captureTranscriptResponseSchema,
	connectionConnectResponseSchema,
	connectionDisconnectResponseSchema,
	connectionListResponseSchema,
	type DeviceRegistrationRequest,
	type DeviceUpdateRequest,
	type DocumentRecord,
	deviceDeleteResponseSchema,
	deviceHeartbeatResponseSchema,
	documentDetailResponseSchema,
	googleAuthorizationCodeResponseSchema,
	type HomeResponse,
	type HomeSectionResponse,
	homeResponseSchema,
	homeSectionResponseSchema,
	type MobileDevice,
	mobileDeviceSchema,
	type NotificationActionResponse,
	type NotificationDetailResponse,
	type NotificationIntent,
	type NotificationPreference,
	type NotificationPreferenceUpdateRequest,
	notificationActionResponseSchema,
	notificationDetailResponseSchema,
	notificationListResponseSchema,
	notificationPreferenceListResponseSchema,
	notificationPreferenceSchema,
	type PrivacySettings,
	type PrivacySettingsUpdateRequest,
	privacySettingsSchema,
	type Reminder,
	type ReminderCreateRequest,
	type ReminderSnoozeRequest,
	type ReminderUpdateRequest,
	reminderActionResponseSchema,
	reminderDetailResponseSchema,
	reminderListResponseSchema,
	type SessionArtifact,
	type SessionArtifactDetailResponse,
	type SessionArtifactListResponse,
	type SessionArtifactSendResponse,
	type SkillCreateRequest,
	type SkillListItem,
	type SkillRecord,
	type SkillUpdateRequest,
	sessionArtifactDetailResponseSchema,
	sessionArtifactListResponseSchema,
	sessionArtifactSendResponseSchema,
	skillDeleteResponseSchema,
	skillDetailResponseSchema,
	skillListResponseSchema,
	type ThreadCreateRequest,
	type ThreadDetailResponse,
	type ThreadEventsResponse,
	type ThreadListResponse,
	type ThreadMessageCreateRequest,
	type ThreadMessageListResponse,
	type ThreadMessageSendResponse,
	type ThreadMessageStreamEvent,
	type ThreadPermissionModeUpdateRequest,
	type ToolCatalogResponse,
	type TranscriptionRealtimeTokenResponse,
	threadDetailResponseSchema,
	threadEventsResponseSchema,
	threadListResponseSchema,
	threadMessageListResponseSchema,
	threadMessageSendResponseSchema,
	threadMessageStreamEventSchema,
	threadStopResponseSchema,
	toolCatalogResponseSchema,
	transcriptionRealtimeTokenResponseSchema,
} from "@unison/contracts";
import type { z } from "zod";

import { mobileEnv } from "./env";

export class MobileApiError extends Error {
	readonly status: number;
	/** Machine-readable error code from the API envelope (e.g. "google_not_connected"). */
	readonly code?: string;

	constructor(message: string, status: number, code?: string) {
		super(message);
		this.name = "MobileApiError";
		this.status = status;
		this.code = code;
	}
}

type RequestOptions = {
	body?: unknown;
	method?: "DELETE" | "GET" | "PATCH" | "POST" | "PUT";
	token: string;
};

type StreamOptions = {
	fromEventIndex?: number;
	onEvent(event: ThreadMessageStreamEvent): void;
	sessionId: string;
	signal?: AbortSignal;
	threadId: string;
	token: string;
};

type AppEventStreamOptions = {
	after?: number;
	onActivity?(): void;
	onEvent(event: AppEvent): void;
	signal?: AbortSignal;
	token: string;
};

const REQUEST_TIMEOUT_MS = 30_000;

async function requestJson<T>(
	path: string,
	schema: z.ZodType<T>,
	options: RequestOptions,
): Promise<T> {
	// A hard timeout so a stalled connection rejects instead of pinning the caller's
	// loading state forever (AbortSignal.timeout isn't reliably on Hermes yet).
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

	let response: Response;

	try {
		response = await fetch(`${mobileEnv.apiBaseUrl}${path}`, {
			body: options.body ? JSON.stringify(options.body) : undefined,
			headers: {
				authorization: `Bearer ${options.token}`,
				"content-type": "application/json",
			},
			method: options.method ?? "GET",
			signal: controller.signal,
		});
	} catch (caught) {
		if (controller.signal.aborted) {
			throw new MobileApiError("The request timed out. Check your connection and try again.", 0);
		}

		throw caught;
	} finally {
		clearTimeout(timeout);
	}

	const payload = await response.json().catch(() => null);

	if (!response.ok) {
		const message =
			typeof payload?.error?.message === "string"
				? payload.error.message
				: `Request failed with status ${response.status}.`;
		const code = typeof payload?.error?.code === "string" ? payload.error.code : undefined;
		throw new MobileApiError(message, response.status, code);
	}

	return schema.parse(payload);
}

export async function bootstrapMobileAccount(input: {
	displayName?: string;
	timezone?: string;
	token: string;
}): Promise<BootstrapResponse> {
	return requestJson("/v1/mobile/onboarding/bootstrap", bootstrapResponseSchema, {
		body: {
			displayName: input.displayName,
			timezone: input.timezone,
		},
		method: "POST",
		token: input.token,
	});
}

export async function registerMobileDevice(
	token: string,
	request: DeviceRegistrationRequest,
): Promise<MobileDevice> {
	return requestJson("/v1/mobile/devices", mobileDeviceSchema, {
		body: request,
		method: "POST",
		token,
	});
}

export async function heartbeatMobileDevice(input: {
	deviceId: string;
	token: string;
}): Promise<MobileDevice> {
	const response = await requestJson(
		`/v1/mobile/devices/${input.deviceId}/heartbeat`,
		deviceHeartbeatResponseSchema,
		{
			method: "POST",
			token: input.token,
		},
	);

	return response.device;
}

export async function updateMobileDevice(input: {
	deviceId: string;
	request: DeviceUpdateRequest;
	token: string;
}): Promise<MobileDevice> {
	return requestJson(`/v1/mobile/devices/${input.deviceId}`, mobileDeviceSchema, {
		body: input.request,
		method: "PATCH",
		token: input.token,
	});
}

export async function getHome(token: string): Promise<HomeResponse> {
	return requestJson("/v1/home", homeResponseSchema, {
		token,
	});
}

export async function getHomeSection(input: {
	limit?: number;
	sectionId: HomeResponse["sections"][number]["id"];
	token: string;
}): Promise<HomeSectionResponse> {
	const params = new URLSearchParams();

	if (input.limit) {
		params.set("limit", String(input.limit));
	}

	const suffix = params.toString() ? `?${params.toString()}` : "";

	return requestJson(`/v1/home/sections/${input.sectionId}${suffix}`, homeSectionResponseSchema, {
		token: input.token,
	});
}

export async function deleteMobileDevice(input: {
	deviceId: string;
	token: string;
}): Promise<void> {
	await requestJson(`/v1/mobile/devices/${input.deviceId}`, deviceDeleteResponseSchema, {
		method: "DELETE",
		token: input.token,
	});
}

export async function getPrivacySettings(token: string): Promise<PrivacySettings> {
	return requestJson("/v1/settings/privacy", privacySettingsSchema, {
		token,
	});
}

export async function getRealtimeTranscriptionToken(
	token: string,
): Promise<TranscriptionRealtimeTokenResponse> {
	return requestJson("/v1/transcription/realtime-token", transcriptionRealtimeTokenResponseSchema, {
		method: "POST",
		token,
	});
}

export async function listConnections(token: string): Promise<Connection[]> {
	const response = await requestJson("/v1/connections", connectionListResponseSchema, {
		token,
	});

	return response.connections;
}

export async function listTools(
	token: string,
	surface: "anchored" | "automation" | "chat" = "automation",
): Promise<ToolCatalogResponse> {
	return requestJson(
		`/v1/tools?surface=${encodeURIComponent(surface)}`,
		toolCatalogResponseSchema,
		{
			token,
		},
	);
}

export async function connectProvider(input: {
	provider: ConnectionProvider;
	token: string;
}): Promise<ConnectionConnectResponse> {
	return requestJson(`/v1/connections/${input.provider}/connect`, connectionConnectResponseSchema, {
		method: "POST",
		token: input.token,
	});
}

export async function authorizeGoogleWithCode(input: {
	code: string;
	token: string;
}): Promise<Connection> {
	const response = await requestJson(
		"/v1/connections/google/authorize",
		googleAuthorizationCodeResponseSchema,
		{
			body: { code: input.code },
			method: "POST",
			token: input.token,
		},
	);

	return response.connection;
}

export async function disconnectProvider(input: {
	provider: ConnectionProvider;
	token: string;
}): Promise<ConnectionDisconnectResponse> {
	return requestJson(`/v1/connections/${input.provider}`, connectionDisconnectResponseSchema, {
		method: "DELETE",
		token: input.token,
	});
}

export async function listCaptures(token: string): Promise<Capture[]> {
	const response = await requestJson("/v1/captures", captureListResponseSchema, {
		token,
	});

	return response.captures;
}

export async function getCapture(token: string, captureId: string): Promise<Capture> {
	const response = await requestJson(`/v1/captures/${captureId}`, captureDetailResponseSchema, {
		token,
	});

	return response.capture;
}

export async function getCaptureTranscript(input: {
	captureId: string;
	token: string;
}): Promise<CaptureTranscriptResponse> {
	return requestJson(
		`/v1/captures/${input.captureId}/transcript`,
		captureTranscriptResponseSchema,
		{
			token: input.token,
		},
	);
}

export async function startAudioCapture(
	token: string,
	request: CaptureAudioStartRequest,
): Promise<Capture> {
	const response = await requestJson("/v1/captures/audio/start", captureAudioStartResponseSchema, {
		body: request,
		method: "POST",
		token,
	});

	return response.capture;
}

export async function submitCaptureTranscript(
	token: string,
	request: CaptureTranscriptRequest,
): Promise<Capture> {
	const response = await requestJson("/v1/captures/transcript", captureDetailResponseSchema, {
		body: request,
		method: "POST",
		token,
	});

	return response.capture;
}

export async function finishAudioCapture(input: {
	captureId: string;
	request: Omit<CaptureTranscriptRequest, "captureId" | "clientCaptureId"> & {
		clientCaptureId?: string;
	};
	token: string;
}): Promise<Capture> {
	const response = await requestJson(
		`/v1/captures/audio/${input.captureId}/finish`,
		captureDetailResponseSchema,
		{
			body: input.request,
			method: "POST",
			token: input.token,
		},
	);

	return response.capture;
}

export async function cancelAudioCapture(input: {
	captureId: string;
	token: string;
}): Promise<Capture> {
	const response = await requestJson(
		`/v1/captures/audio/${input.captureId}/cancel`,
		captureDetailResponseSchema,
		{
			method: "POST",
			token: input.token,
		},
	);

	return response.capture;
}

export async function requestCaptureAudioUploadUrls(input: {
	captureId: string;
	request: CaptureAudioUploadUrlRequest;
	token: string;
}): Promise<CaptureAudioUploadUrlResponse> {
	return requestJson(
		`/v1/captures/${input.captureId}/audio/upload-url`,
		captureAudioUploadUrlResponseSchema,
		{
			body: input.request,
			method: "POST",
			token: input.token,
		},
	);
}

export async function completeCaptureAudioUpload(input: {
	captureId: string;
	request: CaptureAudioUploadCompleteRequest;
	token: string;
}): Promise<CaptureAudioUploadCompleteResponse> {
	return requestJson(
		`/v1/captures/${input.captureId}/audio/complete`,
		captureAudioUploadCompleteResponseSchema,
		{
			body: input.request,
			method: "POST",
			token: input.token,
		},
	);
}

export async function updatePrivacySettings(
	token: string,
	request: PrivacySettingsUpdateRequest,
): Promise<PrivacySettings> {
	return requestJson("/v1/settings/privacy", privacySettingsSchema, {
		body: request,
		method: "PATCH",
		token,
	});
}

export async function getAgentAccountPolicy(token: string): Promise<AgentAccountPolicyResponse> {
	return requestJson("/v1/agent/account-policy", agentAccountPolicyResponseSchema, {
		token,
	});
}

export async function updateAgentAccountPolicy(
	token: string,
	request: AgentAccountPolicyUpdateRequest,
): Promise<AgentAccountPolicyResponse> {
	return requestJson("/v1/agent/account-policy", agentAccountPolicyResponseSchema, {
		body: request,
		method: "PATCH",
		token,
	});
}

export async function listThreads(token: string): Promise<ThreadListResponse> {
	return requestJson("/v1/threads", threadListResponseSchema, {
		token,
	});
}

export async function createThread(
	token: string,
	request: ThreadCreateRequest,
): Promise<ThreadDetailResponse> {
	return requestJson("/v1/threads", threadDetailResponseSchema, {
		body: request,
		method: "POST",
		token,
	});
}

export async function updateThreadPermissionMode(
	token: string,
	threadId: string,
	request: ThreadPermissionModeUpdateRequest,
): Promise<ThreadDetailResponse> {
	return requestJson(`/v1/threads/${threadId}/permission-mode`, threadDetailResponseSchema, {
		body: request,
		method: "PATCH",
		token,
	});
}

export async function listThreadMessages(
	token: string,
	threadId: string,
): Promise<ThreadMessageListResponse> {
	return requestJson(`/v1/threads/${threadId}/messages`, threadMessageListResponseSchema, {
		token,
	});
}

/** Durable transcript of past turns (tool cards + text) for cold reloads. */
export async function listThreadEvents(
	token: string,
	threadId: string,
): Promise<ThreadEventsResponse> {
	return requestJson(`/v1/threads/${threadId}/events`, threadEventsResponseSchema, {
		token,
	});
}

export async function listThreadArtifacts(
	token: string,
	threadId: string,
): Promise<SessionArtifactListResponse> {
	return requestJson(`/v1/threads/${threadId}/artifacts`, sessionArtifactListResponseSchema, {
		token,
	});
}

/** Load a single artifact (the live payload + updatedAt that the email module edits). */
export async function getArtifact(
	token: string,
	artifactId: string,
): Promise<SessionArtifactDetailResponse> {
	return requestJson(`/v1/artifacts/${artifactId}`, sessionArtifactDetailResponseSchema, {
		token,
	});
}

/** Load a document (title + markdown content) — the artifacts sheet's document viewer. */
export async function getDocument(token: string, documentId: string): Promise<DocumentRecord> {
	const response = await requestJson(`/v1/documents/${documentId}`, documentDetailResponseSchema, {
		token,
	});

	return response.document;
}

/** Shallow-merge edits (subject/body/recipients) into an artifact payload (PATCH, 409 on stale baseUpdatedAt). */
export async function updateArtifact(
	token: string,
	artifactId: string,
	request: ArtifactUpdateRequest,
): Promise<SessionArtifact> {
	const response = await requestJson(
		`/v1/artifacts/${artifactId}`,
		sessionArtifactDetailResponseSchema,
		{ body: request, method: "PATCH", token },
	);

	return response.artifact;
}

/** Send an email-draft artifact from the user's connected Google account. */
export async function sendArtifactEmail(
	token: string,
	artifactId: string,
): Promise<SessionArtifactSendResponse> {
	return requestJson(`/v1/artifacts/${artifactId}/send`, sessionArtifactSendResponseSchema, {
		method: "POST",
		token,
	});
}

export async function sendThreadMessage(
	token: string,
	threadId: string,
	request: ThreadMessageCreateRequest,
): Promise<ThreadMessageSendResponse> {
	return requestJson(`/v1/threads/${threadId}/messages`, threadMessageSendResponseSchema, {
		body: request,
		method: "POST",
		token,
	});
}

export async function admitThreadMessage(
	token: string,
	request: ThreadMessageCreateRequest,
): Promise<ThreadMessageSendResponse> {
	return requestJson("/v1/threads/admit", threadMessageSendResponseSchema, {
		body: request,
		method: "POST",
		token,
	});
}

export async function stopThreadGeneration(input: {
	sessionId?: string;
	threadId: string;
	token: string;
}): Promise<boolean> {
	const response = await requestJson(
		`/v1/threads/${input.threadId}/stop`,
		threadStopResponseSchema,
		{
			body: input.sessionId ? { sessionId: input.sessionId } : {},
			method: "POST",
			token: input.token,
		},
	);

	return response.stopped;
}

export async function streamThreadEvents(options: StreamOptions): Promise<void> {
	const params = new URLSearchParams({
		sessionId: options.sessionId,
	});

	if (options.fromEventIndex !== undefined) {
		params.set("fromEventIndex", String(options.fromEventIndex));
	}

	const response = await fetch(
		`${mobileEnv.apiBaseUrl}/v1/threads/${options.threadId}/stream?${params.toString()}`,
		{
			headers: {
				accept: "text/event-stream",
				authorization: `Bearer ${options.token}`,
			},
			method: "GET",
			signal: options.signal,
		},
	);

	if (!response.ok) {
		throw new MobileApiError(`Stream failed with status ${response.status}.`, response.status);
	}

	const body = response.body;

	if (!body || !("getReader" in body)) {
		flushSseBuffer(await response.text(), options.onEvent, threadMessageStreamEventSchema);
		return;
	}

	const reader = body.getReader();
	const decoder = new TextDecoder();
	let buffer = "";

	while (true) {
		const { done, value } = await reader.read();

		if (done) {
			break;
		}

		buffer = emitSseBlocks(
			buffer + decoder.decode(value, { stream: true }),
			options.onEvent,
			threadMessageStreamEventSchema,
		);
	}

	flushSseBuffer(buffer + decoder.decode(), options.onEvent, threadMessageStreamEventSchema);
}

export async function streamAppEvents(options: AppEventStreamOptions): Promise<void> {
	const params = new URLSearchParams();

	if (options.after !== undefined) {
		params.set("after", String(options.after));
	}

	const suffix = params.toString() ? `?${params.toString()}` : "";
	const response = await fetch(`${mobileEnv.apiBaseUrl}/v1/events${suffix}`, {
		headers: {
			accept: "text/event-stream",
			authorization: `Bearer ${options.token}`,
		},
		method: "GET",
		signal: options.signal,
	});

	if (!response.ok) {
		throw new MobileApiError(
			`Event stream failed with status ${response.status}.`,
			response.status,
		);
	}

	const body = response.body;

	if (!body || !("getReader" in body)) {
		flushSseBuffer(await response.text(), options.onEvent, appEventSchema);
		return;
	}

	const reader = body.getReader();
	const decoder = new TextDecoder();
	let buffer = "";

	while (true) {
		const { done, value } = await reader.read();

		if (done) {
			break;
		}

		options.onActivity?.();
		buffer = emitSseBlocks(
			buffer + decoder.decode(value, { stream: true }),
			options.onEvent,
			appEventSchema,
		);
	}

	flushSseBuffer(buffer + decoder.decode(), options.onEvent, appEventSchema);
}

export async function listReminders(token: string): Promise<Reminder[]> {
	const response = await requestJson("/v1/reminders", reminderListResponseSchema, {
		token,
	});

	return response.reminders;
}

export async function getReminder(token: string, reminderId: string): Promise<Reminder> {
	const response = await requestJson(`/v1/reminders/${reminderId}`, reminderDetailResponseSchema, {
		token,
	});

	return response.reminder;
}

export async function createReminder(
	token: string,
	request: ReminderCreateRequest,
): Promise<Reminder> {
	const response = await requestJson("/v1/reminders", reminderDetailResponseSchema, {
		body: request,
		method: "POST",
		token,
	});

	return response.reminder;
}

export async function updateReminder(input: {
	reminderId: string;
	request: ReminderUpdateRequest;
	token: string;
}): Promise<Reminder> {
	const response = await requestJson(
		`/v1/reminders/${input.reminderId}`,
		reminderDetailResponseSchema,
		{
			body: input.request,
			method: "PATCH",
			token: input.token,
		},
	);

	return response.reminder;
}

// ----- Automations -----

export async function listAutomationTemplates(token: string): Promise<AutomationTemplate[]> {
	const response = await requestJson(
		"/v1/automations/templates",
		automationTemplateListResponseSchema,
		{ token },
	);

	return response.templates;
}

export async function listAutomations(token: string): Promise<AutomationWithRelations[]> {
	const response = await requestJson("/v1/automations", automationListResponseSchema, {
		token,
	});

	return response.automations;
}

export async function createAutomation(
	token: string,
	request: AutomationCreateRequest,
): Promise<AutomationActionResponse> {
	return requestJson("/v1/automations", automationActionResponseSchema, {
		body: request,
		method: "POST",
		token,
	});
}

export async function getAutomation(
	token: string,
	automationId: string,
): Promise<AutomationDetailResponse> {
	return requestJson(`/v1/automations/${automationId}`, automationDetailResponseSchema, {
		token,
	});
}

export async function getAutomationMemories(
	token: string,
	automationId: string,
): Promise<AutomationMemoryResponse> {
	return requestJson(`/v1/automations/${automationId}/memories`, automationMemoryResponseSchema, {
		token,
	});
}

export async function updateAutomationMemories(input: {
	automationId: string;
	request: AutomationMemoryPatchRequest;
	token: string;
}): Promise<AutomationMemoryResponse> {
	return requestJson(
		`/v1/automations/${input.automationId}/memories`,
		automationMemoryResponseSchema,
		{
			body: input.request,
			method: "PATCH",
			token: input.token,
		},
	);
}

export async function previewAutomationPrompt(
	token: string,
	automationId: string,
): Promise<AutomationPromptPreviewResponse> {
	return requestJson(
		`/v1/automations/${automationId}/prompt-preview`,
		automationPromptPreviewResponseSchema,
		{ token },
	);
}

export async function dryRunAutomation(
	token: string,
	automationId: string,
	request: AutomationDryRunRequest = {},
): Promise<AutomationDryRunResponse> {
	return requestJson(`/v1/automations/${automationId}/dry-run`, automationDryRunResponseSchema, {
		body: request,
		method: "POST",
		token,
	});
}

export async function exportAutomation(
	token: string,
	automationId: string,
): Promise<AutomationExportResponse> {
	return requestJson(`/v1/automations/${automationId}/export`, automationExportResponseSchema, {
		token,
	});
}

export async function importAutomation(
	token: string,
	request: AutomationImportRequest,
): Promise<AutomationActionResponse> {
	return requestJson("/v1/automations/import", automationActionResponseSchema, {
		body: request,
		method: "POST",
		token,
	});
}

export async function updateAutomation(input: {
	automationId: string;
	request: AutomationUpdateRequest;
	token: string;
}): Promise<AutomationActionResponse> {
	return requestJson(`/v1/automations/${input.automationId}`, automationActionResponseSchema, {
		body: input.request,
		method: "PATCH",
		token: input.token,
	});
}

export async function updateAutomationSettings(input: {
	automationId: string;
	request: AutomationSettingsUpdateRequest;
	token: string;
}): Promise<AutomationActionResponse> {
	return requestJson(
		`/v1/automations/${input.automationId}/settings`,
		automationActionResponseSchema,
		{
			body: input.request,
			method: "PATCH",
			token: input.token,
		},
	);
}

export async function updateAutomationAccountScope(input: {
	automationId: string;
	request: AutomationAccountScopeUpdateRequest;
	token: string;
}): Promise<AutomationActionResponse> {
	return requestJson(
		`/v1/automations/${input.automationId}/account-scope`,
		automationActionResponseSchema,
		{
			body: input.request,
			method: "PATCH",
			token: input.token,
		},
	);
}

export async function createAutomationTrigger(input: {
	automationId: string;
	request: AutomationTriggerCreateRequest;
	token: string;
}): Promise<AutomationActionResponse> {
	return requestJson(
		`/v1/automations/${input.automationId}/triggers`,
		automationActionResponseSchema,
		{
			body: input.request,
			method: "POST",
			token: input.token,
		},
	);
}

export async function updateAutomationTrigger(input: {
	automationId: string;
	request: AutomationTriggerUpdateRequest;
	token: string;
	triggerId: string;
}): Promise<AutomationActionResponse> {
	return requestJson(
		`/v1/automations/${input.automationId}/triggers/${input.triggerId}`,
		automationActionResponseSchema,
		{
			body: input.request,
			method: "PATCH",
			token: input.token,
		},
	);
}

export async function disableAutomationTrigger(input: {
	automationId: string;
	token: string;
	triggerId: string;
}): Promise<AutomationActionResponse> {
	return requestJson(
		`/v1/automations/${input.automationId}/triggers/${input.triggerId}`,
		automationActionResponseSchema,
		{
			method: "DELETE",
			token: input.token,
		},
	);
}

export async function updateAutomationTools(input: {
	automationId: string;
	request: AutomationToolsUpdateRequest;
	token: string;
}): Promise<AutomationActionResponse> {
	return requestJson(
		`/v1/automations/${input.automationId}/tools`,
		automationActionResponseSchema,
		{
			body: input.request,
			method: "PATCH",
			token: input.token,
		},
	);
}

export async function getAutomationWebhook(input: {
	automationId: string;
	token: string;
}): Promise<AutomationWebhookActionResponse> {
	return requestJson(
		`/v1/automations/${input.automationId}/webhook`,
		automationWebhookActionResponseSchema,
		{ token: input.token },
	);
}

export async function updateAutomationWebhook(input: {
	automationId: string;
	request: AutomationWebhookUpdateRequest;
	token: string;
}): Promise<AutomationWebhookActionResponse> {
	return requestJson(
		`/v1/automations/${input.automationId}/webhook`,
		automationWebhookActionResponseSchema,
		{
			body: input.request,
			method: "PATCH",
			token: input.token,
		},
	);
}

export async function runAutomation(
	token: string,
	automationId: string,
): Promise<AutomationInvocation> {
	const response = await requestJson(
		`/v1/automations/${automationId}/run`,
		automationRunNowResponseSchema,
		{ body: {}, method: "POST", token },
	);

	return response.invocation;
}

export async function listAutomationInvocations(
	token: string,
	automationId: string,
): Promise<AutomationInvocation[]> {
	const response = await requestJson(
		`/v1/automations/${automationId}/invocations`,
		automationInvocationListResponseSchema,
		{ token },
	);

	return response.invocations;
}

export async function getAutomationRunDetail(input: {
	automationId: string;
	invocationId: string;
	token: string;
}): Promise<AutomationRunDetailResponse> {
	return requestJson(
		`/v1/automations/${input.automationId}/invocations/${input.invocationId}`,
		automationRunDetailResponseSchema,
		{ token: input.token },
	);
}

export async function completeReminder(input: {
	reminderId: string;
	token: string;
}): Promise<Reminder> {
	const response = await requestJson(
		`/v1/reminders/${input.reminderId}/complete`,
		reminderActionResponseSchema,
		{
			method: "POST",
			token: input.token,
		},
	);

	return response.reminder;
}

export async function snoozeReminder(input: {
	reminderId: string;
	request: ReminderSnoozeRequest;
	token: string;
}): Promise<Reminder> {
	const response = await requestJson(
		`/v1/reminders/${input.reminderId}/snooze`,
		reminderActionResponseSchema,
		{
			body: input.request,
			method: "POST",
			token: input.token,
		},
	);

	return response.reminder;
}

// ----- Tool approvals & permissions -----

export async function listApprovals(input: {
	sessionId?: string;
	status?: AgentToolApprovalStatus;
	token: string;
}): Promise<AgentToolApproval[]> {
	const params = new URLSearchParams();

	if (input.status) {
		params.set("status", input.status);
	}

	if (input.sessionId) {
		params.set("sessionId", input.sessionId);
	}

	const suffix = params.toString() ? `?${params.toString()}` : "";
	const response = await requestJson(
		`/v1/agent/tool-approvals${suffix}`,
		agentToolApprovalListResponseSchema,
		{ token: input.token },
	);

	return response.approvals;
}

export async function decideApproval(input: {
	approvalId: string;
	request: AgentToolApprovalDecisionRequest;
	token: string;
}): Promise<AgentToolApproval> {
	const response = await requestJson(
		`/v1/agent/tool-approvals/${input.approvalId}`,
		agentToolApprovalActionResponseSchema,
		{
			body: input.request,
			method: "POST",
			token: input.token,
		},
	);

	return response.approval;
}

export async function listToolPermissions(token: string): Promise<AgentToolPermission[]> {
	const response = await requestJson(
		"/v1/agent/tool-permissions",
		agentToolPermissionListResponseSchema,
		{ token },
	);

	return response.permissions;
}

export async function updateToolPermission(input: {
	request: AgentToolPermissionUpdateRequest;
	token: string;
	toolName: string;
}): Promise<AgentToolPermission> {
	const response = await requestJson(
		`/v1/agent/tool-permissions/${encodeURIComponent(input.toolName)}`,
		agentToolPermissionActionResponseSchema,
		{
			body: input.request,
			method: "PUT",
			token: input.token,
		},
	);

	return response.permission;
}

export async function listNotificationPreferences(
	token: string,
): Promise<NotificationPreference[]> {
	const response = await requestJson(
		"/v1/notification-preferences",
		notificationPreferenceListResponseSchema,
		{ token },
	);

	return response.preferences;
}

export async function updateNotificationPreference(input: {
	request: NotificationPreferenceUpdateRequest;
	token: string;
}): Promise<NotificationPreference> {
	return requestJson("/v1/notification-preferences", notificationPreferenceSchema, {
		body: input.request,
		method: "PATCH",
		token: input.token,
	});
}

export async function listNotifications(token: string): Promise<NotificationIntent[]> {
	const response = await requestJson("/v1/notifications", notificationListResponseSchema, {
		token,
	});

	return response.notifications;
}

export async function getNotification(
	token: string,
	notificationId: string,
): Promise<NotificationDetailResponse> {
	return requestJson(`/v1/notifications/${notificationId}`, notificationDetailResponseSchema, {
		token,
	});
}

export async function openNotification(input: {
	notificationId: string;
	token: string;
}): Promise<NotificationActionResponse> {
	return requestJson(
		`/v1/notifications/${input.notificationId}/opened`,
		notificationActionResponseSchema,
		{
			method: "POST",
			token: input.token,
		},
	);
}

// ----- Skills -----

export async function listSkills(token: string): Promise<SkillListItem[]> {
	const response = await requestJson("/v1/skills", skillListResponseSchema, { token });

	return response.skills;
}

export async function getSkill(input: { skillId: string; token: string }): Promise<SkillRecord> {
	const response = await requestJson(`/v1/skills/${input.skillId}`, skillDetailResponseSchema, {
		token: input.token,
	});

	return response.skill;
}

export async function createSkill(input: {
	request: SkillCreateRequest;
	token: string;
}): Promise<SkillRecord> {
	const response = await requestJson("/v1/skills", skillDetailResponseSchema, {
		body: input.request,
		method: "POST",
		token: input.token,
	});

	return response.skill;
}

export async function updateSkill(input: {
	request: SkillUpdateRequest;
	skillId: string;
	token: string;
}): Promise<SkillRecord> {
	const response = await requestJson(`/v1/skills/${input.skillId}`, skillDetailResponseSchema, {
		body: input.request,
		method: "PATCH",
		token: input.token,
	});

	return response.skill;
}

export async function deleteSkill(input: { skillId: string; token: string }): Promise<void> {
	await requestJson(`/v1/skills/${input.skillId}`, skillDeleteResponseSchema, {
		method: "DELETE",
		token: input.token,
	});
}
