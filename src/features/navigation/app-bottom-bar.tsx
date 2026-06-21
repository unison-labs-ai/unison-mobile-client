import { type Href, router, usePathname } from "expo-router";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
	Alert,
	type LayoutChangeEvent,
	PanResponder,
	Pressable,
	StyleSheet,
	Text,
	View,
} from "react-native";
import Animated, {
	Easing,
	interpolate,
	runOnJS,
	type SharedValue,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getHome, listApprovals, listConnections } from "../../lib/api";
import { impactMedium, impactSoft, selectionTick } from "../../lib/haptics";
import { useApiQuery } from "../../lib/query";
import { STREAM_STALE_TIME } from "../../lib/query-client";
import { queryKeys } from "../../lib/query-keys";
import { Avatar } from "../../ui/avatar";
import { BOTTOM_BAR_HEIGHT } from "../../ui/bottom-bar";
import { DictationWave } from "../../ui/dictation-wave";
import { Icon, type IconName } from "../../ui/icons";
import { colors, opacity, radii, spacing } from "../../ui/theme";
import { fontFamily, type } from "../../ui/typography";
import { useAuth } from "../auth/auth-context";
import { CaptureOverlay } from "../capture/capture-overlay";
import { registerRecordingControls } from "../capture/recording-control";
import { useCapture } from "../capture/use-capture";

// The floating bottom bar (navigation.md §2) — ONE morphing container:
//
//   nav     → the pill fills the row (slots evenly spread) next to the mic
//   menu    → the pill itself GROWS into the menu panel (height + radius
//             morph, content crossfade) — Linear's grammar: the bar becomes
//             the menu, nothing fades in from elsewhere
//   capture → the pill's slots crossfade into the live dictation waveform
//             while the mic becomes the stop control, under a blurred overlay
//
// Mounted ONCE in the (app) layout as persistent chrome above the Stack — it
// must never be rendered inside a screen, or page transitions cross-fade two
// copies of the bar (and switching tabs mid-capture kills the recording).
//
// All transitions are driven by shared values set in effects; animated styles
// only READ them (creating animations inside styles restarts them on every
// re-render — the jitter bug this replaces).

type BottomBarSlot = "automations" | "home" | "menu" | "sessions";

type TopLevelPath = "/" | "/activity" | "/automations";

const TOP_LEVEL: Record<TopLevelPath, BottomBarSlot> = {
	"/": "home",
	"/activity": "sessions",
	"/automations": "automations",
};

const SLOT_TARGETS: Record<Exclude<BottomBarSlot, "menu">, TopLevelPath> = {
	automations: "/automations",
	home: "/",
	sessions: "/activity",
};

const SLOTS: { icon: IconName; key: BottomBarSlot; label: string }[] = [
	{ icon: "house", key: "home", label: "Home" },
	{ icon: "history", key: "sessions", label: "Activity" },
	{ icon: "zap", key: "automations", label: "Automations" },
	{ icon: "menu", key: "menu", label: "Menu" },
];

function topLevelSlot(pathname: string): BottomBarSlot | null {
	return pathname in TOP_LEVEL ? TOP_LEVEL[pathname as TopLevelPath] : null;
}

const MENU_ITEMS: { href: Href & string; icon: IconName; label: string }[] = [
	{ href: "/", icon: "house", label: "Home" },
	{ href: "/activity", icon: "history", label: "Activity" },
	{ href: "/automations", icon: "zap", label: "Automations" },
	{ href: "/connections", icon: "plug", label: "Connections" },
	{ href: "/settings", icon: "settings", label: "Settings" },
];

function navigateTopLevel(target: TopLevelPath, pathname: string) {
	if (target === pathname) {
		return;
	}

	if (target === "/") {
		// Home is the stack base — pop back to it rather than stacking a copy.
		router.dismissTo("/");
		return;
	}

	if (pathname === "/") {
		router.push(target);
		return;
	}

	// Sibling top-level destination: swap in place so the stack stays Home → X.
	router.replace(target);
}

function isTopLevelPath(href: string): href is TopLevelPath {
	return href in TOP_LEVEL;
}

// Past this much recorded audio, cancelling asks before discarding.
const DISCARD_CONFIRM_MS = 3000;
// A beat for the success check to register before the overlay collapses home.
const DONE_DISMISS_MS = 380;
// Fallback panel height until the menu content reports its real one.
const MENU_FALLBACK_HEIGHT = 352;

// The open morph is a SPRING with a visible pop — the panel grows fast and
// overshoots its final height by a few percent before settling, the same
// "jumps out at you" read as iOS's native popovers and Linear's panel
// (ζ≈0.68: ~5% overshoot, peak ≈210ms, settled ≈300ms). Interpolations driven
// by it must extrapolate past 1 so the overshoot actually shows in geometry,
// and clamp wherever overshoot is meaningless (opacity, content stagger).
// The close is the opposite grammar: a fast timed collapse, no bounce.
const MORPH_SPRING = {
	damping: 28,
	mass: 1,
	restDisplacementThreshold: 0.001,
	stiffness: 420,
} as const;
const MORPH_EASING = Easing.bezier(0.4, 0, 0.2, 1);
const MORPH_CLOSE = { duration: 110, easing: MORPH_EASING } as const;
// Per-row stagger windows over menuProgress (geometry leads, content follows).
// Linear lands rows ~12ms apart, each finishing exactly as the panel settles —
// the last window must end at 1.0 or the bottom rows never reach full opacity.
const ROW_STAGGER_START = 0.25;
const ROW_STAGGER_STEP = 0.055;
const ROW_FADE_SPAN = 0.42;
// Bar show/hide when leaving/entering the top-level destinations.
const BAR_SHOW = { duration: 160, easing: MORPH_EASING } as const;
const BAR_HIDE = { duration: 120, easing: MORPH_EASING } as const;

function badgeLabel(count: number): string {
	return count > 9 ? "9+" : String(count);
}

// One staggered menu row: fades + rises in its own window over menuProgress
// (top rows first), exactly as Linear's panel reveals its content. onLayout
// reports the row's slot in panel coordinates for the scrub gesture.
function StaggeredRow({
	children,
	index,
	onLayout,
	progress,
}: {
	children: React.ReactNode;
	index: number;
	onLayout?: (event: LayoutChangeEvent) => void;
	progress: SharedValue<number>;
}) {
	const style = useAnimatedStyle(() => {
		const start = ROW_STAGGER_START + index * ROW_STAGGER_STEP;
		const visible = interpolate(progress.value, [start, start + ROW_FADE_SPAN], [0, 1], "clamp");

		return {
			opacity: visible,
			transform: [{ translateY: (1 - visible) * 5 }],
		};
	});

	return (
		<Animated.View onLayout={onLayout} style={style}>
			{children}
		</Animated.View>
	);
}

// The pill's nav slots — memoized so bar re-renders (capture timer ticks at
// 4Hz) don't rebuild the row.
const SlotsRow = memo(function SlotsRow({
	active,
	homeBadgeCount,
	hoverSlot,
	menuWarning,
	onSlotPress,
	scrubbing,
}: {
	active: BottomBarSlot | null;
	homeBadgeCount: number;
	hoverSlot: number | null;
	menuWarning: boolean;
	onSlotPress(slot: BottomBarSlot): void;
	scrubbing: boolean;
}) {
	return (
		<>
			{SLOTS.map((slot, slotIndex) => {
				// While a finger scrubs the dock, the highlight is the finger's alone —
				// it travels slot to slot (and goes dark off-row); the route-active
				// state only shows when no scrub is in flight.
				const highlighted = scrubbing ? hoverSlot === slotIndex : active === slot.key;

				return (
					<Pressable
						accessibilityLabel={slot.label}
						accessibilityRole="button"
						accessibilityState={{ selected: active === slot.key }}
						key={slot.key}
						onPress={() => onSlotPress(slot.key)}
						style={({ pressed }) => [
							styles.slot,
							highlighted ? styles.slotActive : null,
							pressed ? styles.pressed : null,
						]}
					>
						<Icon color={highlighted ? colors.ink : colors.inkSubtle} name={slot.icon} size={20} />
						{slot.key === "home" && homeBadgeCount > 0 ? (
							<View style={styles.badge}>
								<Text style={styles.badgeText}>{badgeLabel(homeBadgeCount)}</Text>
							</View>
						) : null}
						{slot.key === "menu" && menuWarning ? <View style={styles.warningDot} /> : null}
					</Pressable>
				);
			})}
		</>
	);
});

export function AppBottomBar() {
	const pathname = usePathname();
	const { bootstrap } = useAuth();
	const insets = useSafeAreaInsets();

	const [menuOpen, setMenuOpen] = useState(false);
	const [capturing, setCapturing] = useState(false);
	const capture = useCapture();
	const { cancel: cancelCapture, phase } = capture;

	const home = useApiQuery(
		queryKeys.home,
		useCallback(async (token: string) => getHome(token), []),
		{ staleTime: STREAM_STALE_TIME },
	);
	const approvals = useApiQuery(
		queryKeys.approvalsPending,
		useCallback(async (token: string) => listApprovals({ status: "pending", token }), []),
		{ staleTime: STREAM_STALE_TIME },
	);
	const connections = useApiQuery(
		queryKeys.connections,
		useCallback(async (token: string) => listConnections(token), []),
		{ staleTime: 5 * 60_000 },
	);

	const reviewCount =
		home.data?.sections.find((section) => section.id === "ready_for_review")?.totalCount ?? 0;
	const homeBadgeCount = (approvals.data?.length ?? 0) + reviewCount;
	const menuWarning =
		connections.data?.some(
			(connection) => connection.status === "error" || connection.status === "revoked",
		) ?? false;

	const active = topLevelSlot(pathname);
	// The bar is mounted once at the layout level (persistent chrome — it never
	// participates in page transitions, exactly like Linear's). On non-top-level
	// routes it steps back: quick fade + drop while the pushed screen fades in.
	const barVisible = active !== null || capturing;
	const profile = bootstrap?.profile;
	const brainName = bootstrap?.tenant.displayName ?? "Unison";

	// ----- Animation state: shared values driven by effects, read by styles -----

	const menuProgress = useSharedValue(0);
	const captureProgress = useSharedValue(0);
	const barProgress = useSharedValue(barVisible ? 1 : 0);
	const menuContentHeight = useSharedValue(MENU_FALLBACK_HEIGHT);
	const [scrimMounted, setScrimMounted] = useState(false);

	useEffect(() => {
		if (menuOpen) {
			setScrimMounted(true);
			menuProgress.value = withSpring(1, MORPH_SPRING);
			return;
		}

		menuProgress.value = withTiming(0, MORPH_CLOSE, (finished) => {
			if (finished) {
				runOnJS(setScrimMounted)(false);
			}
		});
	}, [menuOpen, menuProgress]);

	useEffect(() => {
		barProgress.value = barVisible ? withTiming(1, BAR_SHOW) : withTiming(0, BAR_HIDE);
	}, [barProgress, barVisible]);

	// Deep links (notification routing) can navigate while the menu is open —
	// collapse it over the swapped page, the same read as a menu-row navigation.
	useEffect(() => {
		if (!(pathname in TOP_LEVEL)) {
			setMenuOpen(false);
		}
	}, [pathname]);

	useEffect(() => {
		captureProgress.value = capturing ? withSpring(1, MORPH_SPRING) : withTiming(0, MORPH_CLOSE);
	}, [capturing, captureProgress]);

	// The morph itself: the pill IS the menu — height and radius interpolate,
	// content crossfades inside (slots out fast, menu in late).
	const pillStyle = useAnimatedStyle(() => ({
		borderRadius: interpolate(menuProgress.value, [0, 1], [BOTTOM_BAR_HEIGHT / 2, 20]),
		height: interpolate(
			menuProgress.value,
			[0, 1],
			[BOTTOM_BAR_HEIGHT, Math.max(menuContentHeight.value, BOTTOM_BAR_HEIGHT)],
		),
	}));

	const slotsStyle = useAnimatedStyle(() => ({
		opacity: interpolate(
			Math.max(menuProgress.value, captureProgress.value),
			[0, 0.25],
			[1, 0],
			"clamp",
		),
	}));

	const waveStyle = useAnimatedStyle(() => ({
		opacity: interpolate(captureProgress.value, [0.4, 1], [0, 1], "clamp"),
	}));

	const scrimStyle = useAnimatedStyle(() => ({
		// The spring overshoots past 1 — meaningful for geometry, not opacity.
		opacity: Math.min(1, menuProgress.value),
	}));

	const barStyle = useAnimatedStyle(() => ({
		opacity: barProgress.value,
		transform: [{ translateY: (1 - barProgress.value) * 14 }],
	}));

	const micStyle = useAnimatedStyle(() => ({
		opacity: 1 - captureProgress.value,
		transform: [{ scale: 1 - captureProgress.value * 0.4 }],
	}));

	const stopStyle = useAnimatedStyle(() => ({
		opacity: captureProgress.value,
		transform: [{ scale: 0.6 + captureProgress.value * 0.4 }],
	}));

	// ----- Menu -----

	const closeMenu = useCallback(() => setMenuOpen(false), []);

	// Navigate FIRST, close after: the page swaps beneath the open panel and the
	// panel collapses over it — Linear's menu reveals the destination as it
	// closes rather than closing onto the stale page.
	const onMenuNavigate = useCallback(
		(href: Href & string) => {
			selectionTick();

			if (isTopLevelPath(href)) {
				navigateTopLevel(href, pathname);
			} else {
				router.push(href);
			}

			closeMenu();
		},
		[closeMenu, pathname],
	);

	// ----- Menu scrubbing: drag across the open panel, a selection tick per
	// row the finger crosses, release to commit — iOS context-menu grammar. ---

	const [hoverIndex, setHoverIndex] = useState<number | null>(null);
	// True from the moment the panel claims the drag until the finger lifts —
	// while set, the rows' highlight belongs to the finger alone (the
	// route-active row goes quiet instead of leaving two rows lit).
	const [menuScrubbing, setMenuScrubbing] = useState(false);
	const menuContentRef = useRef<View>(null);
	// Scrub targets in menuContent coordinates: MENU_ITEMS by index, account last.
	const rowBoundsRef = useRef<{ bottom: number; top: number }[]>([]);
	const contentWindowTopRef = useRef(0);
	const hoverRef = useRef<number | null>(null);
	const menuOpenRef = useRef(false);
	menuOpenRef.current = menuOpen;

	const setHover = useCallback((index: number | null) => {
		if (hoverRef.current === index) {
			return;
		}

		hoverRef.current = index;
		setHoverIndex(index);

		if (index !== null) {
			selectionTick();
		}
	}, []);

	const hoverTargetAt = useCallback((contentY: number): number | null => {
		const bounds = rowBoundsRef.current;

		for (let index = 0; index < bounds.length; index += 1) {
			const row = bounds[index];

			if (row && contentY >= row.top && contentY < row.bottom) {
				return index;
			}
		}

		return null;
	}, []);

	const commitHover = useCallback(() => {
		const index = hoverRef.current;

		setHover(null);

		if (index === null) {
			return;
		}

		if (index < MENU_ITEMS.length) {
			onMenuNavigate(MENU_ITEMS[index].href);
			return;
		}

		onMenuNavigate("/settings/account");
	}, [onMenuNavigate, setHover]);

	const menuPan = useRef(
		PanResponder.create({
			// Taps stay with the row Pressables; the panel claims the gesture only
			// once the finger actually travels.
			onStartShouldSetPanResponder: () => false,
			onMoveShouldSetPanResponder: (_event, gesture) =>
				menuOpenRef.current && Math.abs(gesture.dx) + Math.abs(gesture.dy) > 8,
			onPanResponderGrant: () => {
				// moveY is in window coordinates; capture the panel's origin once per
				// gesture (the panel only scrubs when fully open, so it is at rest).
				menuContentRef.current?.measureInWindow((_x, y) => {
					contentWindowTopRef.current = y;
				});
				menuScrubbingRef.current(true);
			},
			onPanResponderMove: (_event, gesture) => {
				hoverFromWindowYRef.current(gesture.moveY);
			},
			onPanResponderRelease: () => {
				commitHoverRef.current();
				menuScrubbingRef.current(false);
			},
			onPanResponderTerminate: () => {
				setHoverRef.current(null);
				menuScrubbingRef.current(false);
			},
		}),
	).current;

	// The PanResponder is created once; route the callbacks through refs so it
	// always sees the current handlers.
	const hoverFromWindowYRef = useRef((_windowY: number) => {});
	const commitHoverRef = useRef(() => {});
	const setHoverRef = useRef<(index: number | null) => void>(() => {});
	const menuScrubbingRef = useRef<(scrubbing: boolean) => void>(() => {});
	hoverFromWindowYRef.current = (windowY: number) => {
		setHover(hoverTargetAt(windowY - contentWindowTopRef.current));
	};
	commitHoverRef.current = commitHover;
	setHoverRef.current = setHover;
	menuScrubbingRef.current = setMenuScrubbing;

	// ----- Capture: bar morph + blurred overlay, never a navigation -----

	const startCapture = () => {
		if (capturing) {
			return;
		}

		impactSoft();
		closeMenu();
		setCapturing(true);
		void capture.start();
	};

	const stopCapture = () => {
		if (phase === "recording") {
			impactMedium();
			capture.stop();
			return;
		}

		if (phase === "error" || phase === "idle") {
			void capture.start();
		}
	};

	// Expose start/stop to out-of-band triggers (the Action Button, the Live Activity
	// Stop button) so they drive this one capture instance. Routed through refs so the
	// registered handlers always call the latest closures without re-registering.
	const startCaptureRef = useRef(startCapture);
	startCaptureRef.current = startCapture;
	const stopCaptureRef = useRef(stopCapture);
	stopCaptureRef.current = stopCapture;

	useEffect(
		() =>
			registerRecordingControls({
				start: () => startCaptureRef.current(),
				stop: () => stopCaptureRef.current(),
			}),
		[],
	);

	const dismissCapture = useCallback(() => {
		void cancelCapture();
		setCapturing(false);
	}, [cancelCapture]);

	const cancelCapturePressed = () => {
		if (phase === "recording" && capture.elapsedMs > DISCARD_CONFIRM_MS) {
			Alert.alert("Discard this recording?", undefined, [
				{ style: "cancel", text: "Keep recording" },
				{ onPress: dismissCapture, style: "destructive", text: "Discard" },
			]);
			return;
		}

		dismissCapture();
	};

	// Finalized: collapse the overlay, then land on Home where the live card
	// takes over (capture.md §3 — always the same exit).
	useEffect(() => {
		if (phase !== "done") {
			return;
		}

		const id = setTimeout(() => {
			setCapturing(false);
			void cancelCapture(); // resets the hook to idle; nothing server-side remains

			if (pathname !== "/") {
				router.dismissTo("/");
			}
		}, DONE_DISMISS_MS);

		return () => clearTimeout(id);
	}, [cancelCapture, pathname, phase]);

	// Never leak a live recording if this bar unmounts mid-capture.
	const phaseRef = useRef(phase);
	phaseRef.current = phase;

	useEffect(
		() => () => {
			if (phaseRef.current === "recording") {
				void cancelCapture();
			}
		},
		[cancelCapture],
	);

	const onSlotPress = useCallback(
		(slot: BottomBarSlot) => {
			if (slot === "menu") {
				impactSoft();
				setMenuOpen((open) => !open);
				return;
			}

			selectionTick();
			setMenuOpen(false);
			navigateTopLevel(SLOT_TARGETS[slot], pathname);
		},
		[pathname],
	);

	// ----- Dock scrubbing: the open menu's grammar on the collapsed row —
	// touch a slot and drag, the highlight travels with the finger (a tick per
	// slot crossed), release commits the slot under it. Slots are equal-flex,
	// so bounds are plain arithmetic over the measured row. -----

	const [hoverSlot, setHoverSlot] = useState<number | null>(null);
	const [slotScrubbing, setSlotScrubbing] = useState(false);
	const hoverSlotRef = useRef<number | null>(null);
	const slotsScrubRef = useRef<View>(null);
	const slotsWindowRef = useRef({ height: 0, width: 0, x: 0, y: 0 });

	const setSlotHover = useCallback((index: number | null) => {
		if (hoverSlotRef.current === index) {
			return;
		}

		hoverSlotRef.current = index;
		setHoverSlot(index);

		if (index !== null) {
			selectionTick();
		}
	}, []);

	const slotHoverAtWindow = useCallback(
		(windowX: number, windowY: number) => {
			const { height, width, x, y } = slotsWindowRef.current;

			if (width <= 0) {
				return;
			}

			// Drift well off the row and the selection lets go — releasing there
			// commits nothing (the cancel affordance).
			const slack = 36;

			if (windowY < y - slack || windowY > y + height + slack) {
				setSlotHover(null);
				return;
			}

			const index = Math.floor((windowX - x) / (width / SLOTS.length));

			setSlotHover(index >= 0 && index < SLOTS.length ? index : null);
		},
		[setSlotHover],
	);

	const commitSlotHover = useCallback(() => {
		const index = hoverSlotRef.current;

		setSlotHover(null);

		if (index !== null) {
			onSlotPress(SLOTS[index].key);
		}
	}, [onSlotPress, setSlotHover]);

	const slotsPan = useRef(
		PanResponder.create({
			// Taps stay with the slot Pressables; the row claims the gesture only
			// once the finger actually travels.
			onStartShouldSetPanResponder: () => false,
			onMoveShouldSetPanResponder: (_event, gesture) =>
				slotsInteractiveRef.current && Math.abs(gesture.dx) + Math.abs(gesture.dy) > 8,
			onPanResponderGrant: (_event, gesture) => {
				const startX = gesture.x0;
				const startY = gesture.y0;

				slotsScrubRef.current?.measureInWindow((x, y, width, height) => {
					slotsWindowRef.current = { height, width, x, y };
					slotHoverAtWindowRef.current(startX, startY);
				});
				slotScrubbingRef.current(true);
			},
			onPanResponderMove: (_event, gesture) => {
				slotHoverAtWindowRef.current(gesture.moveX, gesture.moveY);
			},
			onPanResponderRelease: () => {
				commitSlotHoverRef.current();
				slotScrubbingRef.current(false);
			},
			onPanResponderTerminate: () => {
				setSlotHoverRef.current(null);
				slotScrubbingRef.current(false);
			},
		}),
	).current;

	const slotsInteractive = !menuOpen && !capturing;

	// Created-once responder → live handlers via refs (same pattern as the menu).
	const slotHoverAtWindowRef = useRef<(windowX: number, windowY: number) => void>(() => {});
	const commitSlotHoverRef = useRef(() => {});
	const setSlotHoverRef = useRef<(index: number | null) => void>(() => {});
	const slotScrubbingRef = useRef<(scrubbing: boolean) => void>(() => {});
	const slotsInteractiveRef = useRef(true);
	slotHoverAtWindowRef.current = slotHoverAtWindow;
	commitSlotHoverRef.current = commitSlotHover;
	setSlotHoverRef.current = setSlotHover;
	slotScrubbingRef.current = setSlotScrubbing;
	slotsInteractiveRef.current = slotsInteractive;

	return (
		<>
			<CaptureOverlay
				elapsedMs={capture.elapsedMs}
				error={capture.error}
				level={capture.level}
				link={capture.link}
				onCancel={cancelCapturePressed}
				onCirclePress={stopCapture}
				phase={phase}
				visible={capturing}
			/>
			{scrimMounted ? (
				<Animated.View
					pointerEvents={menuOpen ? "auto" : "none"}
					style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}
				>
					<Pressable
						accessibilityLabel="Close menu"
						onPress={closeMenu}
						style={StyleSheet.absoluteFill}
					/>
				</Animated.View>
			) : null}
			<Animated.View
				pointerEvents={barVisible ? "box-none" : "none"}
				style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, spacing.sm) }, barStyle]}
			>
				<Animated.View style={[styles.pill, pillStyle]}>
					{/* Menu content — always mounted (measured once), revealed by the
					    geometry morph; rows stagger in top-down (Linear's reveal). The
					    pan handlers add finger-scrubbing across rows with a haptic tick
					    per row crossed; plain taps still land on the Pressables. */}
					<View
						{...menuPan.panHandlers}
						onLayout={(event) => {
							menuContentHeight.value = event.nativeEvent.layout.height;
						}}
						pointerEvents={menuOpen ? "auto" : "none"}
						ref={menuContentRef}
						style={styles.menuContent}
					>
						<StaggeredRow index={0} progress={menuProgress}>
							<View style={styles.menuHeader}>
								<Text numberOfLines={1} style={styles.menuBrain}>
									{brainName}
								</Text>
							</View>
						</StaggeredRow>
						{MENU_ITEMS.map((item, itemIndex) => {
							const isActive = isTopLevelPath(item.href) && pathname === item.href;
							// Scrubbing makes the highlight exclusive to the finger — the
							// active row going quiet is what makes the selection read as
							// "picked up" and carried rather than duplicated.
							const highlight = menuScrubbing ? hoverIndex === itemIndex : isActive;
							const showWarning = item.href === "/connections" && menuWarning;

							return (
								<StaggeredRow
									index={itemIndex + 1}
									key={item.href}
									onLayout={(event) => {
										const { height, y } = event.nativeEvent.layout;

										rowBoundsRef.current[itemIndex] = { bottom: y + height, top: y };
									}}
									progress={menuProgress}
								>
									<Pressable
										accessibilityLabel={item.label}
										accessibilityRole="button"
										onPress={() => onMenuNavigate(item.href)}
										style={({ pressed }) => [
											styles.menuItem,
											highlight ? styles.menuItemActive : null,
											pressed ? styles.pressed : null,
										]}
									>
										<Icon
											color={highlight ? colors.ink : colors.inkMuted}
											name={item.icon}
											size={18}
										/>
										<Text style={[styles.menuLabel, highlight ? styles.menuLabelActive : null]}>
											{item.label}
										</Text>
										{showWarning ? <View style={styles.menuWarningDot} /> : null}
									</Pressable>
								</StaggeredRow>
							);
						})}
						<StaggeredRow
							index={MENU_ITEMS.length + 1}
							onLayout={(event) => {
								const { height, y } = event.nativeEvent.layout;

								rowBoundsRef.current[MENU_ITEMS.length] = { bottom: y + height, top: y };
							}}
							progress={menuProgress}
						>
							<View style={styles.menuDivider} />
							<Pressable
								accessibilityLabel="Account"
								accessibilityRole="button"
								onPress={() => onMenuNavigate("/settings/account")}
								style={({ pressed }) => [
									styles.menuAccount,
									hoverIndex === MENU_ITEMS.length ? styles.menuItemActive : null,
									pressed ? styles.pressed : null,
								]}
							>
								<Avatar
									name={profile?.displayName ?? profile?.email ?? null}
									size={28}
									source={profile?.avatarUrl ?? null}
								/>
								<View style={styles.menuAccountText}>
									<Text numberOfLines={1} style={styles.menuAccountName}>
										{profile?.displayName ?? "Account"}
									</Text>
									{profile?.email ? (
										<Text numberOfLines={1} style={styles.menuAccountEmail}>
											{profile.email}
										</Text>
									) : null}
								</View>
							</Pressable>
						</StaggeredRow>
					</View>
					{/* Nav slots — bottom-anchored so they sit where the pill rests. The
					    inner view is the scrub surface (measured for finger→slot math). */}
					<Animated.View
						pointerEvents={slotsInteractive ? "auto" : "none"}
						style={[styles.slotsRow, slotsStyle]}
					>
						<View {...slotsPan.panHandlers} ref={slotsScrubRef} style={styles.slotsScrub}>
							<SlotsRow
								active={active}
								homeBadgeCount={homeBadgeCount}
								hoverSlot={hoverSlot}
								menuWarning={menuWarning}
								onSlotPress={onSlotPress}
								scrubbing={slotScrubbing}
							/>
						</View>
					</Animated.View>
					{/* Capture waveform — same footprint as the slots. */}
					<Animated.View pointerEvents="none" style={[styles.waveRow, waveStyle]}>
						<DictationWave height={26} level={capture.level} />
					</Animated.View>
				</Animated.View>
				<Pressable
					accessibilityLabel={capturing ? "Stop and save" : "Capture a thought"}
					accessibilityRole="button"
					onPress={capturing ? stopCapture : startCapture}
					style={({ pressed }) => [styles.capture, pressed ? styles.capturePressed : null]}
				>
					<Animated.View style={[styles.captureGlyph, micStyle]}>
						<Icon color={colors.primaryForeground} name="mic" size={22} />
					</Animated.View>
					<Animated.View style={[styles.captureGlyph, stopStyle]}>
						<View style={styles.stopGlyph} />
					</Animated.View>
				</Pressable>
			</Animated.View>
		</>
	);
}

const styles = StyleSheet.create({
	badge: {
		alignItems: "center",
		backgroundColor: colors.skyForeground,
		borderRadius: radii.pill,
		height: 16,
		justifyContent: "center",
		minWidth: 16,
		paddingHorizontal: 4,
		position: "absolute",
		right: 10,
		top: 2,
	},
	badgeText: {
		color: colors.background,
		fontFamily: fontFamily.medium,
		fontSize: 10,
		lineHeight: 12,
	},
	capture: {
		alignItems: "center",
		backgroundColor: colors.primary,
		borderRadius: radii.pill,
		height: BOTTOM_BAR_HEIGHT,
		justifyContent: "center",
		width: BOTTOM_BAR_HEIGHT,
	},
	captureGlyph: {
		alignItems: "center",
		justifyContent: "center",
		position: "absolute",
	},
	capturePressed: {
		opacity: opacity.pressed,
		transform: [{ scale: 0.96 }],
	},
	menuAccount: {
		alignItems: "center",
		borderRadius: radii.md,
		flexDirection: "row",
		gap: spacing.sm,
		minHeight: 52,
		paddingHorizontal: spacing.sm,
	},
	menuAccountEmail: {
		...type.extrasmall,
		color: colors.inkSubtle,
	},
	menuAccountName: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	menuAccountText: {
		flex: 1,
		gap: 1,
	},
	menuBrain: {
		...type.extrasmall,
		color: colors.inkSubtle,
		fontFamily: fontFamily.medium,
	},
	// Anchored to the pill's TOP edge: the edge rises during the morph and the
	// rows ride it, revealed top-down in step with the top-down opacity stagger
	// (bottom-anchoring would reveal them bottom-up, against the stagger).
	menuContent: {
		left: 0,
		padding: spacing.xs,
		position: "absolute",
		right: 0,
		top: 0,
	},
	menuDivider: {
		backgroundColor: colors.line,
		height: 1,
		marginVertical: spacing.xs,
	},
	menuHeader: {
		paddingBottom: spacing.xs,
		paddingHorizontal: spacing.sm,
		paddingTop: spacing.xs,
	},
	menuItem: {
		alignItems: "center",
		borderRadius: radii.md,
		flexDirection: "row",
		gap: spacing.md,
		minHeight: 48,
		paddingHorizontal: spacing.sm,
	},
	menuItemActive: {
		backgroundColor: colors.primarySoft,
	},
	menuLabel: {
		...type.body,
		color: colors.inkMuted,
		flex: 1,
	},
	menuLabelActive: {
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	menuWarningDot: {
		backgroundColor: colors.warning,
		borderRadius: radii.pill,
		height: 8,
		width: 8,
	},
	pill: {
		backgroundColor: "rgba(28, 29, 25, 0.97)", // raised over scrolling content
		borderColor: colors.border,
		borderWidth: 1,
		flex: 1,
		overflow: "hidden",
	},
	pressed: {
		opacity: opacity.pressed,
	},
	scrim: {
		backgroundColor: colors.scrim,
	},
	slot: {
		alignItems: "center",
		borderRadius: radii.pill,
		flex: 1,
		height: 44,
		justifyContent: "center",
	},
	slotActive: {
		backgroundColor: colors.primarySoft,
	},
	slotsRow: {
		alignItems: "center",
		bottom: 4,
		flexDirection: "row",
		left: 4,
		position: "absolute",
		right: 4,
	},
	slotsScrub: {
		alignItems: "center",
		flex: 1,
		flexDirection: "row",
	},
	stopGlyph: {
		backgroundColor: colors.primaryForeground,
		borderRadius: 4,
		height: 16,
		width: 16,
	},
	warningDot: {
		backgroundColor: colors.warning,
		borderRadius: radii.pill,
		height: 8,
		position: "absolute",
		right: 14,
		top: 4,
		width: 8,
	},
	waveRow: {
		alignItems: "center",
		bottom: 0,
		height: BOTTOM_BAR_HEIGHT,
		justifyContent: "center",
		left: 0,
		paddingHorizontal: spacing.md,
		position: "absolute",
		right: 0,
	},
	wrap: {
		alignItems: "flex-end",
		bottom: 0,
		flexDirection: "row",
		gap: spacing.sm,
		left: 0,
		paddingHorizontal: spacing.lg,
		position: "absolute",
		right: 0,
	},
});
