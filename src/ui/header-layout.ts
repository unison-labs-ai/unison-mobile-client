import { Platform } from "react-native";

import { spacing } from "./theme";

const IOS_DYNAMIC_ISLAND_CLEARANCE = 58;
const DEFAULT_STATUS_CLEARANCE = 24;

export function headerSafeTop(topInset: number): number {
	const floor = Platform.OS === "ios" ? IOS_DYNAMIC_ISLAND_CLEARANCE : DEFAULT_STATUS_CLEARANCE;

	return Math.max(topInset, floor);
}

export function headerBarPaddingTop(topInset: number): number {
	return headerSafeTop(topInset) + spacing.sm;
}
