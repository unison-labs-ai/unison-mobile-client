import { describe, expect, test } from "bun:test";

import { displayTitle, formatWhen } from "./feed-format";

describe("displayTitle", () => {
	test("strips a leading astral emoji and its trailing space", () => {
		expect(displayTitle("🚨 Landlord kicking you out")).toBe("Landlord kicking you out");
	});

	test("strips BMP pictographs with variation selectors", () => {
		expect(displayTitle("‼️ Call me now")).toBe("Call me now");
		expect(displayTitle("⚠️Heads up")).toBe("Heads up");
	});

	test("strips stacked markers", () => {
		expect(displayTitle("🔴 🚩 Two flags")).toBe("Two flags");
	});

	test("keeps titles that merely contain emoji later on", () => {
		expect(displayTitle("Party planning 🎉 tonight")).toBe("Party planning 🎉 tonight");
	});

	test("keeps leading quotes and punctuation", () => {
		expect(displayTitle('"Call me now — supplier issue"')).toBe('"Call me now — supplier issue"');
		expect(displayTitle("(no subject)")).toBe("(no subject)");
	});

	test("falls back to the original when the title is only symbols", () => {
		expect(displayTitle("🚨🚨🚨")).toBe("🚨🚨🚨");
	});
});

describe("formatWhen", () => {
	const now = new Date("2026-06-11T15:27:00");

	test("same-day stamps are time-only", () => {
		const formatted = formatWhen("2026-06-11T05:31:00", now);

		expect(formatted).toContain("5:31");
		expect(formatted).not.toContain("Jun");
	});

	test("older stamps are month + day without a time", () => {
		const formatted = formatWhen("2026-06-10T17:31:00", now);

		expect(formatted).toContain("10");
		expect(formatted).not.toContain(":");
	});

	test("invalid input yields an empty string", () => {
		expect(formatWhen("not-a-date", now)).toBe("");
	});
});
