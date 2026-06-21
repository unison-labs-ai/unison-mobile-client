// ────────────────────────────────────────────────────────────────
// Primitives — raw values, named by what they ARE (not how they're used).
// Never reference these directly in components; go through `colors` below.
// ────────────────────────────────────────────────────────────────
const palette = {
	white: "#FBFCFC",
	gray200: "#CDCECD",
	gray400: "#9FA09F",
	ink950: "#151613", // darkest — app background
	ink900: "#181915", // muted surface
	ink800: "#2C2D2A", // raised surface

	green: "#6FBF8E",
	red: "#E0796A",
	amber: "#D9A441",
	blue: "#7FB9DC",
} as const;

// ────────────────────────────────────────────────────────────────
// Semantic tokens — named by ROLE. Multiple roles may resolve to the
// same primitive (e.g. `ink` and `primary` are both white). That's the
// point of the indirection: the name carries the meaning, the value is
// an implementation detail.
// ────────────────────────────────────────────────────────────────
export const colors = {
	// Surfaces
	background: palette.ink950, // #151613
	surface: palette.ink800, // #2C2D2A
	surfaceMuted: palette.ink900, // #181915

	// Text ("ink")
	ink: palette.white, // #FBFCFC
	inkMuted: palette.gray200, // #CDCECD
	inkSubtle: palette.gray400, // #9FA09F

	// Lines — white at low alpha so they sit on any dark surface
	border: "rgba(251, 252, 252, 0.08)", // your 8% value
	borderStrong: "rgba(251, 252, 252, 0.16)", // focused/active container edge (web composer focus)
	line: "rgba(251, 252, 252, 0.05)", // inferred: a touch subtler than border

	// Primary action — SAME value as `ink`, different ROLE.
	// `primaryForeground` is what sits on top of `primary` (see note below).
	primary: palette.white, // #FBFCFC
	primaryForeground: palette.ink950, // #151613
	primarySoft: "rgba(251, 252, 252, 0.10)", // subtle raised / selected state

	// Status (inferred) — accents lifted for contrast on a dark bg.
	// Each has a dark `*Foreground` for text/icons on the solid accent,
	// and a translucent `*Soft` for tinted panel backgrounds.
	positive: palette.green,
	positiveForeground: "#0E1A12",
	positiveSoft: "rgba(111, 191, 142, 0.14)",

	danger: palette.red,
	dangerForeground: "#1E0E0B",
	dangerSoft: "rgba(224, 121, 106, 0.14)",

	warning: palette.amber,
	warningForeground: "#1C1407",
	warningSoft: "rgba(217, 164, 65, 0.14)",

	// Info (inferred) — replaces the old light `sky` panel bg
	sky: "rgba(127, 185, 220, 0.14)",
	skyForeground: palette.blue,

	// Overlays — washes layered over content, not surfaces in their own right.
	scrim: "rgba(0, 0, 0, 0.4)", // behind modals/sheets
	overlay: "rgba(21, 22, 19, 0.64)", // background-tinted wash over media (e.g. uploading thumbs)
	dangerOverlay: "rgba(224, 121, 106, 0.85)", // danger wash over media (failed uploads)
} as const;

// Interaction opacity — one value per state, applied app-wide so feedback
// feels uniform. (Web uses disabled:opacity-50; pressed maps to its hover.)
export const opacity = {
	disabled: 0.5,
	pressed: 0.7,
} as const;

export const radii = {
	lg: 8,
	md: 6,
	pill: 999,
	sm: 4,
} as const;

export const spacing = {
	lg: 20,
	md: 14,
	sm: 10,
	xl: 28,
	xs: 6,
} as const;
