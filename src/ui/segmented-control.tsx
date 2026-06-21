import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
	Easing,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from "react-native-reanimated";

import { colors, opacity, radii, spacing } from "./theme";
import { fontFamily, type } from "./typography";

// Matches the web client's 180ms `ease` thumb slide. Driven on the UI thread via
// Reanimated shared values (no per-frame JS-thread callback as the old
// useNativeDriver:false `Animated` did).
const TIMING = { duration: 180, easing: Easing.bezier(0.25, 0.1, 0.25, 1) } as const;

type Segment = { x: number; width: number };

/**
 * Inline segmented option picker (retention modes, permission decisions).
 * A single `primarySoft` thumb marks the selected option and slides to the
 * option you tap; options themselves stay text-only. Mirrors the web
 * SegmentedControl.
 */
export function SegmentedControl<T extends string>({
	disabled,
	isOptionDisabled,
	onChange,
	options,
	value,
}: {
	disabled?: boolean;
	isOptionDisabled?: (value: T) => boolean;
	onChange: (value: T) => void;
	options: readonly { label: string; value: T }[];
	value: T;
}) {
	const [segments, setSegments] = useState<Partial<Record<T, Segment>>>({});
	const thumbLeft = useSharedValue(0);
	const thumbWidth = useSharedValue(0);
	const thumbPlaced = useRef(false);

	const active = segments[value];

	useEffect(() => {
		if (!active) {
			return;
		}

		// First placement happens before paint settles — jump, don't slide.
		if (!thumbPlaced.current) {
			thumbPlaced.current = true;
			thumbLeft.value = active.x;
			thumbWidth.value = active.width;
			return;
		}

		thumbLeft.value = withTiming(active.x, TIMING);
		thumbWidth.value = withTiming(active.width, TIMING);
	}, [active, thumbLeft, thumbWidth]);

	const thumbStyle = useAnimatedStyle(() => ({
		left: thumbLeft.value,
		width: thumbWidth.value,
	}));

	return (
		<View style={[styles.container, disabled ? styles.disabled : null]}>
			{active ? <Animated.View pointerEvents="none" style={[styles.thumb, thumbStyle]} /> : null}
			{options.map((option) => {
				const isActive = option.value === value;
				const optionDisabled = disabled || isOptionDisabled?.(option.value) === true;

				return (
					<Pressable
						accessibilityRole="button"
						accessibilityState={{ disabled: optionDisabled, selected: isActive }}
						disabled={optionDisabled}
						key={option.value}
						onLayout={(event) => {
							const { width, x } = event.nativeEvent.layout;
							setSegments((current) => {
								const existing = current[option.value];
								if (existing && existing.x === x && existing.width === width) {
									return current;
								}
								return { ...current, [option.value]: { width, x } };
							});
						}}
						onPress={() => onChange(option.value)}
						style={({ pressed }) => [
							styles.option,
							pressed && !optionDisabled ? styles.pressed : null,
						]}
					>
						<Text
							numberOfLines={1}
							style={[
								styles.optionLabel,
								isActive ? styles.optionLabelActive : null,
								optionDisabled ? styles.optionLabelDisabled : null,
							]}
						>
							{option.label}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

const styles = StyleSheet.create({
	container: {
		backgroundColor: colors.surface,
		borderRadius: radii.md,
		flexDirection: "row",
		gap: 2,
		padding: 2,
	},
	disabled: {
		opacity: opacity.disabled,
	},
	option: {
		alignItems: "center",
		flex: 1,
		justifyContent: "center",
		minHeight: 40,
		paddingHorizontal: spacing.sm,
	},
	optionLabel: {
		...type.small,
		color: colors.inkMuted,
		fontFamily: fontFamily.medium,
	},
	optionLabelActive: {
		color: colors.ink,
	},
	optionLabelDisabled: {
		color: colors.inkSubtle,
	},
	pressed: {
		opacity: opacity.pressed,
	},
	thumb: {
		backgroundColor: colors.primarySoft,
		borderRadius: radii.sm,
		bottom: 2,
		position: "absolute",
		top: 2,
	},
});
