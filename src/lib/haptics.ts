import type { ImpactFeedbackStyle } from "expo-haptics";

// Haptic grammar (Linear's): selection ticks for moving between choices —
// bar slots, menu rows, scrubbing across the open menu — and a soft impact
// for surfaces appearing (menu morph, capture start/stop).
//
// Loaded lazily and fire-and-forget: the module is native, so a dev client
// built before the dependency existed (or a simulator, which has no Taptic
// engine) must degrade to a silent no-op rather than crash the bundle. The
// dynamic import's namespace shape also differs between Metro graphs (named
// exports vs everything under `default`), so resolve whichever carries the
// functions and never touch the enum object at runtime — the styles are
// passed as their string values.

type HapticsModule = typeof import("expo-haptics");
type HapticsNamespace = Partial<HapticsModule> & { default?: Partial<HapticsModule> };

let modulePromise: Promise<Partial<HapticsModule> | null> | null = null;

function haptics(): Promise<Partial<HapticsModule> | null> {
	modulePromise ??= import("expo-haptics")
		.then((namespace: HapticsNamespace) => {
			const candidate =
				typeof namespace.impactAsync === "function" ? namespace : (namespace.default ?? null);

			return typeof candidate?.impactAsync === "function" ? candidate : null;
		})
		.catch(() => null);

	return modulePromise;
}

function impact(style: "light" | "medium"): void {
	void haptics().then((h) => h?.impactAsync?.(style as ImpactFeedbackStyle).catch(() => undefined));
}

// A row/slot under the finger changed.
export function selectionTick(): void {
	void haptics().then((h) => h?.selectionAsync?.().catch(() => undefined));
}

// A surface appeared or a mode engaged (menu open, capture start).
export function impactSoft(): void {
	impact("light");
}

// A primary mode change with weight (capture stop & save).
export function impactMedium(): void {
	impact("medium");
}
