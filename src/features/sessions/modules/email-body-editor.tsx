import { forwardRef, useImperativeHandle, useRef } from "react";
import { StyleSheet } from "react-native";
import { WebView } from "react-native-webview";

import { colors } from "../../../ui/theme";
import { buildEmailEditorHtml, type EmailEditorTheme } from "./email-editor-html";

// React-Native side of the TipTap WebView editor. Builds the document once with
// the body seeded, then relays edits up as markdown and lets the host push fresh
// content down (agent edit / 409 reload) via the imperative handle.

export interface EmailBodyEditorHandle {
	/** Replace the editor body (markdown) — used on conflict reload. */
	setContent: (markdown: string) => void;
}

const EDITOR_THEME: EmailEditorTheme = {
	accent: colors.primarySoft,
	background: colors.background,
	border: colors.border,
	ink: colors.ink,
	inkMuted: colors.inkMuted,
	inkSubtle: colors.inkSubtle,
};

// The two Unicode line separators that are valid in JSON strings but terminate
// lines in JS source — they must be escaped before going through injectJavaScript.
const LINE_SEP = String.fromCharCode(0x2028);
const PARA_SEP = String.fromCharCode(0x2029);

/** A JS string literal for the value, safe to drop into injected JS. */
function toJsLiteral(value: string): string {
	return JSON.stringify(value).split(LINE_SEP).join("\\u2028").split(PARA_SEP).join("\\u2029");
}

export const EmailBodyEditor = forwardRef<
	EmailBodyEditorHandle,
	{
		editable: boolean;
		initialMarkdown: string;
		onChange: (markdown: string) => void;
		onReady?: (markdown: string) => void;
	}
>(function EmailBodyEditor({ editable, initialMarkdown, onChange, onReady }, ref) {
	const webRef = useRef<WebView>(null);
	// Build the document once: the seed paints immediately; later changes flow
	// through setContent so we never rebuild (and lose) the live editor.
	const html = useRef(
		buildEmailEditorHtml({ editable, initialMarkdown, theme: EDITOR_THEME }),
	).current;

	useImperativeHandle(
		ref,
		() => ({
			setContent: (markdown: string) => {
				webRef.current?.injectJavaScript(`window.__setContent(${toJsLiteral(markdown)}); true;`);
			},
		}),
		[],
	);

	return (
		<WebView
			automaticallyAdjustContentInsets={false}
			hideKeyboardAccessoryView
			keyboardDisplayRequiresUserAction={false}
			onMessage={(event) => {
				let message: { markdown?: string; type?: string };
				try {
					message = JSON.parse(event.nativeEvent.data);
				} catch {
					return;
				}
				if (message.type === "change" && typeof message.markdown === "string") {
					onChange(message.markdown);
				} else if (message.type === "ready") {
					onReady?.(typeof message.markdown === "string" ? message.markdown : initialMarkdown);
				}
			}}
			originWhitelist={["*"]}
			ref={webRef}
			scrollEnabled={false}
			source={{ baseUrl: "https://localhost/", html }}
			style={styles.web}
		/>
	);
});

const styles = StyleSheet.create({
	web: {
		backgroundColor: colors.background,
		flex: 1,
	},
});
