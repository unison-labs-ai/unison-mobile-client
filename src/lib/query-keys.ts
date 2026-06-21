/**
 * Query-key factory — one source of truth for every cache key so reads, writes,
 * and event-driven invalidation all line up, and so a broad invalidate can hit a
 * whole feature at once. Keys mirror the string keys the old server-state seam
 * used (e.g. "approvals:pending" → ["approvals", "pending"]).
 */
export const queryKeys = {
	home: ["home"] as const,
	homeSection: (sectionId: string) => ["home", "section", sectionId] as const,
	approvalsPending: ["approvals", "pending"] as const,
	threadApprovals: (threadId: string) => ["approvals", "thread", threadId] as const,
	threads: ["threads"] as const,
	threadMessages: (threadId: string) => ["threads", "messages", threadId] as const,
	threadEvents: (threadId: string) => ["threads", "events", threadId] as const,
	captures: ["captures"] as const,
	connections: ["connections"] as const,
	skills: ["skills"] as const,
	toolCatalog: (surface: string) => ["tools", surface] as const,
	toolPermissions: ["tool-permissions"] as const,
	notificationPreferences: ["notification-preferences"] as const,
	privacySettings: ["privacy-settings"] as const,
	automations: ["automations", "list"] as const,
	automationTemplates: ["automations", "templates"] as const,
	automation: (automationId: string) => ["automations", "detail", automationId] as const,
} as const;
