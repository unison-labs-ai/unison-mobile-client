import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import {
	Modal,
	PanResponder,
	Pressable,
	StyleSheet,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import Animated, {
	runOnJS,
	useAnimatedStyle,
	useSharedValue,
	withSpring,
	withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { selectionTick } from "../lib/haptics";
import { BlurOverlay } from "./blur-overlay";
import { Icon } from "./icons";
import { colors, radii, spacing } from "./theme";
import { fontFamily, type } from "./typography";

// The one bottom-sheet shell every in-session drawer is built on (email,
// document, transcript, artifacts). It exists because each of those used to
// roll its own Modal + `maxHeight`-only sheet, which has no *resolved* height:
// inside a `flex-end` column an auto-height sheet shrink-wraps to content, and a
// `flex: 1` body then collapses to nothing (flexBasis 0 with no free space to
// grow into), so the sheet rendered as a crushed strip pinned to the bottom and
// couldn't be dragged. This component fixes both: the sheet is given a DEFINITE
// height (a reanimated shared value, so children always have a bounded box), and
// the handle is draggable between snap points — default height, expand to ~full,
// or fling/drag down to dismiss. Gesture is PanResponder + reanimated (the same
// gesture stack as the bottom bar) so it works reliably inside a RN Modal — the
// pan callbacks write the height shared value directly, which is JS-thread-safe
// in reanimated.

// Snap heights as a fraction of the window. The sheet opens at DEFAULT and can be
// dragged up to EXPANDED or down past the dismiss line to close.
const DEFAULT_FRACTION = 0.66;
const EXPANDED_FRACTION = 0.92;
// Below this fraction of the default height (factoring in a downward fling), a
// release dismisses the sheet instead of snapping back open.
const DISMISS_FRACTION = 0.5;
// px of projected travel per (px/ms) of release velocity — lets a quick flick
// dismiss or expand without dragging the whole way.
const VELOCITY_PROJECTION = 120;

const OPEN_TIMING = { duration: 300 };
const CLOSE_TIMING = { duration: 220 };
const SNAP_SPRING = { damping: 24, mass: 0.7, stiffness: 220 };

export function BottomSheet({
	children,
	onClose,
	title,
	visible,
}: {
	children: ReactNode;
	onClose: () => void;
	/** Optional header title shown to the left of the close button. */
	title?: string;
	visible: boolean;
}) {
	const { height } = useWindowDimensions();
	const insets = useSafeAreaInsets();

	const collapsed = Math.round(height * DEFAULT_FRACTION);
	const expanded = Math.round(
		Math.min(height * EXPANDED_FRACTION, height - insets.top - spacing.md),
	);
	const dismissBelow = collapsed * DISMISS_FRACTION;

	// Drive the sheet height on the UI thread. Children read this as a definite
	// height, which is what keeps `flex: 1` bodies from collapsing.
	const sheetHeight = useSharedValue(0);

	// Keep the Modal mounted through the close animation so it can slide out.
	const [mounted, setMounted] = useState(visible);

	// The PanResponder is created once; live values are read through refs so the
	// handlers never close over stale snap heights / callbacks (the bottom-bar
	// pattern).
	const snapsRef = useRef({ collapsed, dismissBelow, expanded });
	snapsRef.current = { collapsed, dismissBelow, expanded };
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;
	const dragStartHeightRef = useRef(0);

	useEffect(() => {
		if (visible) {
			setMounted(true);
			sheetHeight.value = withTiming(snapsRef.current.collapsed, OPEN_TIMING);
		} else {
			sheetHeight.value = withTiming(0, CLOSE_TIMING, (finished) => {
				if (finished) {
					runOnJS(setMounted)(false);
				}
			});
		}
	}, [visible, sheetHeight]);

	const pan = useRef(
		PanResponder.create({
			// Let taps fall through to the close button / content; only claim the
			// gesture once the finger actually travels vertically.
			onStartShouldSetPanResponder: () => false,
			onMoveShouldSetPanResponder: (_event, gesture) =>
				Math.abs(gesture.dy) > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
			onPanResponderGrant: () => {
				dragStartHeightRef.current = sheetHeight.value;
			},
			onPanResponderMove: (_event, gesture) => {
				const next = dragStartHeightRef.current - gesture.dy;
				sheetHeight.value = Math.min(snapsRef.current.expanded, Math.max(0, next));
			},
			onPanResponderRelease: (_event, gesture) => {
				const {
					collapsed: snapCollapsed,
					dismissBelow: snapDismiss,
					expanded: snapExpanded,
				} = snapsRef.current;
				const projected = sheetHeight.value - gesture.vy * VELOCITY_PROJECTION;
				if (projected < snapDismiss) {
					onCloseRef.current();
					return;
				}
				const target =
					Math.abs(projected - snapExpanded) < Math.abs(projected - snapCollapsed)
						? snapExpanded
						: snapCollapsed;
				if (target !== dragStartHeightRef.current) {
					selectionTick();
				}
				sheetHeight.value = withSpring(target, SNAP_SPRING);
			},
			onPanResponderTerminate: () => {
				const { collapsed: snapCollapsed, expanded: snapExpanded } = snapsRef.current;
				const current = sheetHeight.value;
				const target =
					Math.abs(current - snapExpanded) < Math.abs(current - snapCollapsed)
						? snapExpanded
						: snapCollapsed;
				sheetHeight.value = withSpring(target, SNAP_SPRING);
			},
		}),
	).current;

	const sheetStyle = useAnimatedStyle(() => ({ height: sheetHeight.value }));
	const backdropStyle = useAnimatedStyle(() => ({
		opacity: Math.min(1, sheetHeight.value / collapsed),
	}));

	if (!mounted) {
		return null;
	}

	return (
		<Modal animationType="none" onRequestClose={onClose} transparent visible={mounted}>
			<View style={styles.root}>
				<Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, backdropStyle]}>
					<BlurOverlay />
				</Animated.View>
				<Pressable accessibilityLabel="Close" onPress={onClose} style={StyleSheet.absoluteFill} />
				<Animated.View style={[styles.sheet, sheetStyle]}>
					<View {...pan.panHandlers} style={styles.handle}>
						<View style={styles.grabber} />
						<View style={styles.headerRow}>
							{title ? (
								<Text numberOfLines={1} style={styles.title}>
									{title}
								</Text>
							) : (
								<View style={styles.headerSpacer} />
							)}
							<Pressable accessibilityLabel="Close" hitSlop={10} onPress={onClose}>
								<Icon color={colors.inkMuted} name="close" size={22} />
							</Pressable>
						</View>
					</View>
					<View style={[styles.body, { paddingBottom: insets.bottom }]}>{children}</View>
				</Animated.View>
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	body: {
		flex: 1,
	},
	grabber: {
		alignSelf: "center",
		backgroundColor: colors.borderStrong,
		borderRadius: radii.pill,
		height: 4,
		marginTop: spacing.sm,
		width: 36,
	},
	handle: {
		paddingHorizontal: spacing.lg,
	},
	headerRow: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.sm,
		justifyContent: "space-between",
		minHeight: 28,
		paddingTop: spacing.xs,
	},
	headerSpacer: {
		flex: 1,
	},
	root: {
		flex: 1,
		justifyContent: "flex-end",
	},
	sheet: {
		backgroundColor: colors.background,
		borderColor: colors.border,
		borderTopLeftRadius: radii.lg,
		borderTopRightRadius: radii.lg,
		borderWidth: 1,
		overflow: "hidden",
	},
	title: {
		...type.body,
		color: colors.ink,
		flex: 1,
		fontFamily: fontFamily.medium,
	},
});
