import type { Session, ThreadOrigin } from "@unison/contracts";

import type { IconName } from "../../ui/icons";

// The session-canonical origin vocabulary (decisions.md MD-8): one label and
// one glyph per origin, used identically by badges, rows, and filters.
export type OriginKey = "automation" | "capture" | "chat" | "connector" | "system";

export const ORIGIN_META: Record<OriginKey, { icon: IconName; label: string }> = {
	automation: { icon: "zap", label: "Automation" },
	capture: { icon: "mic", label: "Recording" },
	chat: { icon: "message-square", label: "Chat" },
	connector: { icon: "globe", label: "Connector" },
	system: { icon: "terminal", label: "System" },
};

// A capture session can predate the origin column (type === "capture" with
// origin "user"); fold both spellings into one key.
export function sessionOriginKey(session: Session): OriginKey {
	if (session.origin === "capture" || session.type === "capture") {
		return "capture";
	}

	if (session.origin === "automation") {
		return "automation";
	}

	if (session.origin === "connector") {
		return "connector";
	}

	if (session.origin === "system") {
		return "system";
	}

	return "chat";
}

export function originKeyForFilter(origin: ThreadOrigin | "all"): OriginKey | null {
	if (origin === "all") {
		return null;
	}

	return origin === "user" ? "chat" : origin;
}
