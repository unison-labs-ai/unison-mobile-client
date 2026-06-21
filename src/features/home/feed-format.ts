// Pure display helpers for feed rows (Home + section panel). Kept free of
// React Native imports so they stay unit-testable under bun.

// Feeds read best with short, scannable stamps: time-of-day for today,
// month + day for anything older. The full date+time belongs on detail
// screens, not in a list column.
export function formatWhen(value: string, now: Date = new Date()): string {
	const date = new Date(value);

	if (Number.isNaN(date.getTime())) {
		return "";
	}

	const sameDay =
		date.getDate() === now.getDate() &&
		date.getMonth() === now.getMonth() &&
		date.getFullYear() === now.getFullYear();

	if (sameDay) {
		return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
	}

	return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

// Notification titles sometimes arrive with a leading emoji marker; the ones
// the device font stack can't map render as tofu boxes, so trim leading
// pictographs/symbols (and stray joiners/variation selectors) and let the
// words carry the row. Ranges: arrows through dingbats (2190-2BFF),
// supplemental punctuation (2E00-2E7F), variation selectors (FE00-FE0F),
// ZWJ (200D), keycap combiner (20E3), the BMP emoji singletons outside those
// blocks (203C, 2049, 2122, 2139, 3030, 303D, 3297, 3299), and any surrogate
// pair (all astral-plane emoji).
const LEADING_PICTOGRAPHS =
	/^(?:[\u203C\u2049\u2122\u2139\u2190-\u2BFF\u2E00-\u2E7F\u3030\u303D\u3297\u3299]|[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uFE00-\uFE0F]|\u200D|\u20E3|\s)+/;

export function displayTitle(title: string): string {
	const stripped = title.replace(LEADING_PICTOGRAPHS, "");

	return stripped.length > 0 ? stripped : title;
}
