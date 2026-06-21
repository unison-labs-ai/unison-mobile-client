// The TipTap editor that runs *inside* a WebView so the mobile email module
// edits rich text exactly like the web module (same StarterKit, same markdown
// bridge). Markdown is canonical: the host (RN) passes markdown in and gets
// markdown back, and the marked → HTML → ProseMirror → turndown round trip is
// byte-for-byte the same config as clients/web markdown-bridge.ts, so a draft
// edited on mobile and on web normalize identically.
//
// Libraries load from a pinned CDN (esm.sh) — the email flow is inherently
// online (it syncs to a server-side artifact + Gmail), so there is no offline
// regression. Hardening follow-up: bundle these locally to drop the runtime CDN
// dependency before GA (App Store guideline 2.5.2).

export interface EmailEditorTheme {
	accent: string;
	background: string;
	border: string;
	ink: string;
	inkMuted: string;
	inkSubtle: string;
}

// Pinned to clients/web/package.json so web and mobile share the exact editor.
const TIPTAP = "3.26.1";
const MARKED = "18.0.5";
const TURNDOWN = "7.2.4";
const TURNDOWN_GFM = "1.0.2";

// The two Unicode line separators that survive JSON.stringify but terminate
// lines in JS source — they must be escaped before being embedded in <script>.
const LINE_SEP = String.fromCharCode(0x2028);
const PARA_SEP = String.fromCharCode(0x2029);

// Lucide glyphs (24×24 stroke icons) — the same set the web DocumentToolbar uses.
const ICONS: Record<string, string> = {
	bold: '<path d="M14 12a4 4 0 0 0 0-8H6v8"/><path d="M15 20a4 4 0 0 0 0-8H6v8Z"/>',
	braces:
		'<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1"/><path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/>',
	code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
	h1: '<path d="M4 12h8"/><path d="M4 18V6"/><path d="M12 18V6"/><path d="m17 12 3-2v8"/>',
	h2: '<path d="M4 12h8"/><path d="M4 18V6"/><path d="M12 18V6"/><path d="M21 18h-4c0-4 4-3 4-6 0-1.5-2-2.5-4-1"/>',
	h3: '<path d="M4 12h8"/><path d="M4 18V6"/><path d="M12 18V6"/><path d="M17.5 10.5c1.7-1 3.5 0 3.5 1.5a2 2 0 0 1-2 2"/><path d="M17 17.5c2 1.5 4 .3 4-1.5a2 2 0 0 0-2-2"/>',
	italic:
		'<line x1="19" x2="10" y1="4" y2="4"/><line x1="14" x2="5" y1="20" y2="20"/><line x1="15" x2="9" y1="4" y2="20"/>',
	list: '<line x1="8" x2="21" y1="6" y2="6"/><line x1="8" x2="21" y1="12" y2="12"/><line x1="8" x2="21" y1="18" y2="18"/><line x1="3" x2="3.01" y1="6" y2="6"/><line x1="3" x2="3.01" y1="12" y2="12"/><line x1="3" x2="3.01" y1="18" y2="18"/>',
	listOrdered:
		'<line x1="10" x2="21" y1="6" y2="6"/><line x1="10" x2="21" y1="12" y2="12"/><line x1="10" x2="21" y1="18" y2="18"/><path d="M4 6h1v4"/><path d="M4 10h2"/><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"/>',
	minus: '<path d="M5 12h14"/>',
	quote:
		'<path d="M3 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"/>',
	redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13"/>',
	strike:
		'<path d="M16 4H9a3 3 0 0 0-2.83 4"/><path d="M14 12a4 4 0 0 1 0 8H6"/><line x1="4" x2="20" y1="12" y2="12"/>',
	undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11"/>',
};

function icon(name: keyof typeof ICONS): string {
	return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
}

// One toolbar button. `cmd` is dispatched to the editor command map below;
// `mark`/`level` drive the active-state highlight.
function button(cmd: string, label: string, glyph: keyof typeof ICONS): string {
	return `<button type="button" class="tb" data-cmd="${cmd}" aria-label="${label}" title="${label}" onmousedown="event.preventDefault()">${icon(glyph)}</button>`;
}

const TOOLBAR = [
	button("h1", "Heading 1", "h1"),
	button("h2", "Heading 2", "h2"),
	button("h3", "Heading 3", "h3"),
	'<span class="div"></span>',
	button("bold", "Bold", "bold"),
	button("italic", "Italic", "italic"),
	button("strike", "Strikethrough", "strike"),
	button("code", "Inline code", "code"),
	'<span class="div"></span>',
	button("bulletList", "Bullet list", "list"),
	button("orderedList", "Numbered list", "listOrdered"),
	button("blockquote", "Quote", "quote"),
	button("codeBlock", "Code block", "braces"),
	button("hr", "Divider", "minus"),
	'<span class="div"></span>',
	button("undo", "Undo", "undo"),
	button("redo", "Redo", "redo"),
].join("");

/** Embed a string into a <script> safely (no `</script>` / U+2028 breakouts). */
function embed(value: string): string {
	return JSON.stringify(value)
		.replace(/</g, "\\u003c")
		.split(LINE_SEP)
		.join("\\u2028")
		.split(PARA_SEP)
		.join("\\u2029");
}

/**
 * Build the self-contained editor document. `initialMarkdown` is seeded
 * directly (no host round trip), so the body is visible the instant the WebView
 * paints. The host can later replace content via `window.__setContent(md)`.
 */
export function buildEmailEditorHtml(options: {
	editable: boolean;
	initialMarkdown: string;
	theme: EmailEditorTheme;
}): string {
	const { editable, initialMarkdown, theme } = options;

	return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<style>
  :root {
    --bg: ${theme.background};
    --ink: ${theme.ink};
    --ink-muted: ${theme.inkMuted};
    --ink-subtle: ${theme.inkSubtle};
    --border: ${theme.border};
    --accent: ${theme.accent};
  }
  * { -webkit-tap-highlight-color: transparent; box-sizing: border-box; }
  html, body { margin: 0; padding: 0; height: 100%; background: var(--bg); }
  body { display: flex; flex-direction: column; color: var(--ink);
    font: 15px/1.55 -apple-system, system-ui, sans-serif; -webkit-text-size-adjust: 100%; }
  #toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 2px;
    padding: 6px 10px; border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); }
  .tb { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px;
    padding: 0; border: none; border-radius: 7px; background: transparent; color: var(--ink-subtle);
    cursor: pointer; -webkit-appearance: none; }
  .tb:active { background: var(--accent); }
  .tb.on { background: var(--accent); color: var(--ink); }
  .tb[disabled] { opacity: 0.35; }
  .tb svg { pointer-events: none; }
  .div { width: 1px; height: 16px; margin: 0 4px; background: var(--border); }
  #editor { flex: 1; overflow-y: auto; padding: 16px 18px 32px; -webkit-overflow-scrolling: touch; }
  .ProseMirror { outline: none; min-height: 100%; color: var(--ink); }
  .ProseMirror:focus { outline: none; }
  .ProseMirror p { margin: 0 0 12px; }
  .ProseMirror h1 { font-size: 22px; font-weight: 600; margin: 18px 0 8px; }
  .ProseMirror h2 { font-size: 18px; font-weight: 600; margin: 16px 0 8px; }
  .ProseMirror h3 { font-size: 16px; font-weight: 600; margin: 14px 0 6px; }
  .ProseMirror ul, .ProseMirror ol { padding-left: 22px; margin: 0 0 12px; }
  .ProseMirror li { margin: 2px 0; }
  .ProseMirror blockquote { border-left: 3px solid var(--border); margin: 0 0 12px; padding-left: 12px; color: var(--ink-muted); }
  .ProseMirror code { background: var(--accent); border-radius: 4px; padding: 1px 5px; font-size: 13px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .ProseMirror pre { background: var(--accent); border-radius: 8px; padding: 12px; overflow-x: auto; margin: 0 0 12px; }
  .ProseMirror pre code { background: none; padding: 0; }
  .ProseMirror hr { border: none; border-top: 1px solid var(--border); margin: 16px 0; }
  .ProseMirror a { color: var(--ink); text-decoration: underline; }
  .ProseMirror p.is-editor-empty:first-child::before { content: "Write your email…"; color: var(--ink-subtle);
    float: left; height: 0; pointer-events: none; }
</style>
</head>
<body>
  <div id="toolbar">${TOOLBAR}</div>
  <div id="editor"></div>
  <script type="module">
    import { Editor } from "https://esm.sh/@tiptap/core@${TIPTAP}?deps=@tiptap/pm@${TIPTAP}";
    import StarterKit from "https://esm.sh/@tiptap/starter-kit@${TIPTAP}?deps=@tiptap/core@${TIPTAP},@tiptap/pm@${TIPTAP}";
    import { marked } from "https://esm.sh/marked@${MARKED}";
    import TurndownService from "https://esm.sh/turndown@${TURNDOWN}";
    import { gfm } from "https://esm.sh/turndown-plugin-gfm@${TURNDOWN_GFM}";

    const post = (msg) => window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(msg));

    // Identical config to clients/web markdown-bridge.ts so serialization matches.
    const turndown = new TurndownService({
      bulletListMarker: "-", codeBlockStyle: "fenced", emDelimiter: "_", headingStyle: "atx", hr: "---",
    });
    turndown.use(gfm);
    const mdToHtml = (md) => marked.parse(md ?? "", { async: false, breaks: false, gfm: true });
    const htmlToMd = (html) => turndown.turndown(html);

    let saveTimer = null;
    const scheduleChange = () => {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { saveTimer = null; post({ type: "change", markdown: htmlToMd(editor.getHTML()) }); }, 250);
    };

    const editor = new Editor({
      element: document.getElementById("editor"),
      extensions: [StarterKit],
      content: mdToHtml(${embed(initialMarkdown)}),
      editable: ${editable ? "true" : "false"},
      autofocus: false,
      onUpdate: scheduleChange,
      onSelectionUpdate: refreshToolbar,
      onTransaction: refreshToolbar,
    });

    const run = {
      h1: () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
      h2: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
      h3: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
      bold: () => editor.chain().focus().toggleBold().run(),
      italic: () => editor.chain().focus().toggleItalic().run(),
      strike: () => editor.chain().focus().toggleStrike().run(),
      code: () => editor.chain().focus().toggleCode().run(),
      bulletList: () => editor.chain().focus().toggleBulletList().run(),
      orderedList: () => editor.chain().focus().toggleOrderedList().run(),
      blockquote: () => editor.chain().focus().toggleBlockquote().run(),
      codeBlock: () => editor.chain().focus().toggleCodeBlock().run(),
      hr: () => editor.chain().focus().setHorizontalRule().run(),
      undo: () => editor.chain().focus().undo().run(),
      redo: () => editor.chain().focus().redo().run(),
    };
    const activeState = {
      h1: () => editor.isActive("heading", { level: 1 }),
      h2: () => editor.isActive("heading", { level: 2 }),
      h3: () => editor.isActive("heading", { level: 3 }),
      bold: () => editor.isActive("bold"), italic: () => editor.isActive("italic"),
      strike: () => editor.isActive("strike"), code: () => editor.isActive("code"),
      bulletList: () => editor.isActive("bulletList"), orderedList: () => editor.isActive("orderedList"),
      blockquote: () => editor.isActive("blockquote"), codeBlock: () => editor.isActive("codeBlock"),
    };

    function refreshToolbar() {
      for (const el of document.querySelectorAll(".tb")) {
        const cmd = el.getAttribute("data-cmd");
        if (activeState[cmd]) el.classList.toggle("on", activeState[cmd]());
        if (cmd === "undo") el.toggleAttribute("disabled", !editor.can().undo());
        if (cmd === "redo") el.toggleAttribute("disabled", !editor.can().redo());
      }
    }

    for (const el of document.querySelectorAll(".tb")) {
      el.addEventListener("click", () => { const cmd = el.getAttribute("data-cmd"); run[cmd] && run[cmd](); });
    }

    // Host → editor: replace content (409 reload / agent edit) without losing the seed otherwise.
    window.__setContent = (md) => { editor.commands.setContent(mdToHtml(md)); };
    window.__setEditable = (on) => { editor.setEditable(!!on); };

    refreshToolbar();
    post({ type: "ready", markdown: htmlToMd(editor.getHTML()) });
  </script>
</body>
</html>`;
}
