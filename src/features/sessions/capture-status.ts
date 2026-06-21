import type { Capture } from "@unison/contracts";

// The live card's truthful status line (capture.md §4): what the agent is
// doing with a capture, phrased so the row never claims more than it knows.
// Returns null when the default origin label is the right thing to show.
export function captureStatusLine(input: {
	capture: Capture | null;
	live: boolean;
	needsReview: boolean;
}): { line: string; live: boolean } | null {
	const { capture, live, needsReview } = input;

	if (!capture) {
		return null;
	}

	if (capture.status === "failed") {
		return { line: "Processing failed", live: false };
	}

	if (
		capture.status === "recording" ||
		capture.status === "transcribing" ||
		capture.status === "finalized" ||
		capture.status === "processing"
	) {
		return { line: "Processing…", live: true };
	}

	if (needsReview) {
		return { line: "Needs review", live: false };
	}

	if (live) {
		return { line: "Working…", live: true };
	}

	if (capture.intent === "note" && capture.status === "processed") {
		return { line: "Saved to memory", live: false };
	}

	if (capture.intent === "meeting" && capture.status === "processed") {
		return { line: capture.summary ? "Summary ready" : "Processed", live: false };
	}

	return null;
}
