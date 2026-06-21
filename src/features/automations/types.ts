import type {
	AutomationInvocationStatus,
	AutomationMode,
	AutomationRunSummaryStatus,
	AutomationStatus,
	AutomationTriggerType,
} from "@unison/contracts";

export type AutomationPillTone = "default" | "good" | "warning";

export function automationStatusLabel(status: AutomationStatus): string {
	switch (status) {
		case "enabled":
			return "Enabled";
		case "disabled":
			return "Disabled";
		case "archived":
			return "Archived";
		default:
			return status;
	}
}

export function automationStatusTone(status: AutomationStatus): AutomationPillTone {
	if (status === "enabled") {
		return "good";
	}
	if (status === "archived") {
		return "warning";
	}
	return "default";
}

export function automationModeLabel(mode: AutomationMode): string {
	switch (mode) {
		case "read_only":
			return "Read only";
		case "approval_required":
			return "Approval required";
		case "autonomous":
			return "Autonomous";
		default:
			return mode;
	}
}

export function triggerTypeLabel(type: AutomationTriggerType): string {
	switch (type) {
		case "manual":
			return "Manual";
		case "automation_call":
			return "Child run";
		case "schedule":
			return "Scheduled";
		case "source_event":
			return "On event";
		case "gmail":
			return "On Gmail message";
		case "calendar":
			return "On calendar change";
		case "capture":
			return "On capture";
		case "meeting":
			return "On meeting completed";
		case "webhook":
			return "On webhook";
		default:
			return type;
	}
}

export function invocationStatusLabel(status: AutomationInvocationStatus): string {
	switch (status) {
		case "pending":
			return "Starting";
		case "dispatched":
			return "Session started";
		case "skipped":
			return "Skipped";
		case "failed":
			return "Failed";
		default:
			return status;
	}
}

export function runSummaryStatusLabel(status: AutomationRunSummaryStatus): string {
	switch (status) {
		case "approval_needed":
			return "Needs approval";
		case "completed":
			return "Completed";
		case "dispatched":
			return "Session started";
		case "failed":
			return "Failed";
		case "incomplete":
			return "Missing output";
		case "pending":
			return "Starting";
		case "running":
			return "Running";
		case "skipped":
			return "Skipped";
		default:
			return status;
	}
}

export function invocationStatusTone(status: AutomationInvocationStatus): AutomationPillTone {
	if (status === "dispatched") {
		return "good";
	}
	if (status === "failed") {
		return "warning";
	}
	return "default";
}

export function formatTimestamp(value: string | null): string {
	if (!value) {
		return "—";
	}
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		return value;
	}
	return date.toLocaleString();
}
