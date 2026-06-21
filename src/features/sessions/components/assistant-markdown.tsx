import { memo, useMemo } from "react";
import { Linking, Platform, StyleSheet, Text, View } from "react-native";

import { colors, radii, spacing } from "../../../ui/theme";
import { fontFamily, type } from "../../../ui/typography";

// System monospace stack — Geist Mono isn't bundled on mobile, and "Courier"
// doesn't exist on Android.
const monoFamily = Platform.select({ android: "monospace", default: "Menlo" });

// A deliberately small markdown renderer (no native deps). Covers the subset the
// agent actually emits — paragraphs, bold/italic/inline-code, links, bullet &
// ordered lists, headings, blockquotes, fenced code — so assistant text and tool
// bodies read like Town.com without pulling in a markdown library (plan D4).
// Unmatched markers fall through as literal text.

type InlineSpan = {
	bold?: boolean;
	code?: boolean;
	href?: string;
	italic?: boolean;
	math?: boolean;
	text: string;
};

const INLINE_PATTERNS: { make: (match: RegExpMatchArray) => InlineSpan; re: RegExp }[] = [
	{ make: (m) => ({ href: m[2], text: m[1] }), re: /^\[([^\]]+)\]\(([^)\s]+)\)/ },
	{ make: (m) => ({ bold: true, text: m[1] }), re: /^\*\*([^*]+)\*\*/ },
	{ make: (m) => ({ bold: true, text: m[1] }), re: /^__([^_]+)__/ },
	{ make: (m) => ({ code: true, text: m[1] }), re: /^`([^`]+)`/ },
	{ make: (m) => ({ math: true, text: m[1] }), re: /^\$(?!\$)(\S(?:[^$\n]*?\S)?)\$(?!\$)/ },
	{ make: (m) => ({ italic: true, text: m[1] }), re: /^\*([^*\n]+)\*/ },
	{ make: (m) => ({ italic: true, text: m[1] }), re: /^_([^_\n]+)_/ },
];

function parseInline(input: string): InlineSpan[] {
	const spans: InlineSpan[] = [];
	let buffer = "";
	let index = 0;

	while (index < input.length) {
		const char = input[index];

		if (char === "*" || char === "_" || char === "`" || char === "[" || char === "$") {
			const rest = input.slice(index);
			let matched = false;

			for (const { make, re } of INLINE_PATTERNS) {
				const match = rest.match(re);

				if (match) {
					if (buffer) {
						spans.push({ text: buffer });
						buffer = "";
					}

					spans.push(make(match));
					index += match[0].length;
					matched = true;
					break;
				}
			}

			if (matched) {
				continue;
			}
		}

		buffer += char;
		index += 1;
	}

	if (buffer) {
		spans.push({ text: buffer });
	}

	return spans;
}

function openHref(href: string) {
	void Linking.openURL(href).catch(() => undefined);
}

function InlineText({ spans, style }: { spans: InlineSpan[]; style?: object }) {
	return (
		<Text style={[styles.paragraph, style]}>
			{spans.map((span, spanIndex) => {
				const spanStyle = [
					span.bold ? styles.bold : null,
					span.italic ? styles.italic : null,
					span.code ? styles.code : null,
					span.math ? styles.math : null,
					span.href ? styles.link : null,
				];
				const key = `${spanIndex}:${span.text}`;

				if (span.href) {
					const href = span.href;
					return (
						<Text key={key} onPress={() => openHref(href)} style={spanStyle}>
							{span.text}
						</Text>
					);
				}

				return (
					<Text key={key} style={spanStyle}>
						{span.text}
					</Text>
				);
			})}
		</Text>
	);
}

type Block =
	| { items: string[]; kind: "ordered"; start: number }
	| { items: string[]; kind: "bullet" }
	| { kind: "code"; text: string }
	| { kind: "heading"; level: number; text: string }
	| { kind: "paragraph"; text: string }
	| { kind: "quote"; text: string };

function parseBlocks(markdown: string): Block[] {
	const lines = markdown.replace(/\r\n/g, "\n").split("\n");
	const blocks: Block[] = [];
	let paragraph: string[] = [];

	const flushParagraph = () => {
		if (paragraph.length > 0) {
			blocks.push({ kind: "paragraph", text: paragraph.join(" ") });
			paragraph = [];
		}
	};

	for (let index = 0; index < lines.length; index += 1) {
		const line = lines[index];
		const trimmed = line.trim();

		if (trimmed.startsWith("```")) {
			flushParagraph();
			const body: string[] = [];
			index += 1;

			while (index < lines.length && !lines[index].trim().startsWith("```")) {
				body.push(lines[index]);
				index += 1;
			}

			blocks.push({ kind: "code", text: body.join("\n") });
			continue;
		}

		if (trimmed.length === 0) {
			flushParagraph();
			continue;
		}

		const heading = trimmed.match(/^(#{1,6})\s+(.*)$/);

		if (heading) {
			flushParagraph();
			blocks.push({ kind: "heading", level: heading[1].length, text: heading[2] });
			continue;
		}

		const quote = trimmed.match(/^>\s?(.*)$/);

		if (quote) {
			flushParagraph();
			const last = blocks[blocks.length - 1];

			if (last && last.kind === "quote") {
				last.text = `${last.text} ${quote[1]}`;
			} else {
				blocks.push({ kind: "quote", text: quote[1] });
			}

			continue;
		}

		const bullet = trimmed.match(/^[-*+]\s+(.*)$/);

		if (bullet) {
			flushParagraph();
			const last = blocks[blocks.length - 1];

			if (last && last.kind === "bullet") {
				last.items.push(bullet[1]);
			} else {
				blocks.push({ items: [bullet[1]], kind: "bullet" });
			}

			continue;
		}

		const ordered = trimmed.match(/^(\d+)\.\s+(.*)$/);

		if (ordered) {
			flushParagraph();
			const last = blocks[blocks.length - 1];

			if (last && last.kind === "ordered") {
				last.items.push(ordered[2]);
			} else {
				blocks.push({ items: [ordered[2]], kind: "ordered", start: Number(ordered[1]) });
			}

			continue;
		}

		paragraph.push(trimmed);
	}

	flushParagraph();
	return blocks;
}

// Memoized: during streaming the parent re-renders on every token, but a settled
// turn's `text` is unchanged so it skips re-render entirely; the active turn's
// markdown is parsed once per text change instead of on every parent render. This
// is what turns the transcript's O(n²) re-parse back into O(n).
export const AssistantMarkdown = memo(function AssistantMarkdown({ text }: { text: string }) {
	const trimmed = text.trim();
	const blocks = useMemo(() => parseBlocks(trimmed), [trimmed]);

	if (blocks.length === 0) {
		return null;
	}

	return (
		<View style={styles.container}>
			{blocks.map((block, blockIndex) => {
				const key = `${block.kind}:${blockIndex}`;

				if (block.kind === "code") {
					return (
						<View key={key} style={styles.codeBlock}>
							<Text style={styles.codeBlockText}>{block.text}</Text>
						</View>
					);
				}

				if (block.kind === "heading") {
					return (
						<InlineText
							key={key}
							spans={parseInline(block.text)}
							style={block.level <= 2 ? styles.headingLarge : styles.heading}
						/>
					);
				}

				if (block.kind === "quote") {
					return (
						<View key={key} style={styles.quote}>
							<InlineText spans={parseInline(block.text)} style={styles.quoteText} />
						</View>
					);
				}

				if (block.kind === "bullet" || block.kind === "ordered") {
					return (
						<View key={key} style={styles.list}>
							{block.items.map((item, itemIndex) => (
								<View key={`${key}:${item}`} style={styles.listItem}>
									<Text style={styles.listMarker}>
										{block.kind === "ordered" ? `${block.start + itemIndex}.` : "•"}
									</Text>
									<InlineText spans={parseInline(item)} style={styles.listItemText} />
								</View>
							))}
						</View>
					);
				}

				return <InlineText key={key} spans={parseInline(block.text)} />;
			})}
		</View>
	);
});

const styles = StyleSheet.create({
	bold: {
		fontFamily: fontFamily.semibold,
	},
	code: {
		backgroundColor: colors.surfaceMuted,
		color: colors.inkMuted,
		fontFamily: monoFamily,
		fontSize: 14,
	},
	codeBlock: {
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.md,
		borderWidth: 1,
		padding: spacing.md,
	},
	codeBlockText: {
		color: colors.inkMuted,
		fontFamily: monoFamily,
		fontSize: 13,
		lineHeight: 18,
	},
	container: {
		gap: spacing.sm,
	},
	// In-flow markdown headings keep a heavier cut than UI chrome so they still
	// stand out against adjacent regular body text.
	heading: {
		color: colors.ink,
		fontFamily: fontFamily.semibold,
		fontSize: 16,
		lineHeight: 24,
	},
	headingLarge: {
		color: colors.ink,
		fontFamily: fontFamily.semibold,
		fontSize: 18,
		lineHeight: 24,
	},
	italic: {
		fontStyle: "italic",
	},
	link: {
		color: colors.skyForeground,
		textDecorationLine: "underline",
	},
	math: {
		color: colors.ink,
		fontFamily: monoFamily,
		fontSize: 15,
	},
	list: {
		gap: spacing.xs,
	},
	listItem: {
		flexDirection: "row",
		gap: spacing.sm,
	},
	listItemText: {
		flex: 1,
	},
	listMarker: {
		...type.body,
		color: colors.inkSubtle,
		minWidth: 16,
	},
	paragraph: {
		...type.body,
		color: colors.ink,
	},
	quote: {
		borderLeftColor: colors.border,
		borderLeftWidth: 2,
		paddingLeft: spacing.md,
	},
	quoteText: {
		color: colors.inkMuted,
	},
});
