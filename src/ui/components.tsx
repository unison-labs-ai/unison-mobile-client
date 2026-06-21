import { type Href, router } from "expo-router";
import { Children, Fragment, type PropsWithChildren } from "react";
import {
	ActivityIndicator,
	Pressable,
	ScrollView,
	StyleSheet,
	Text,
	type TextStyle,
	View,
	type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon } from "./icons";
import { colors, opacity, radii, spacing } from "./theme";
import { fontFamily, type } from "./typography";

type ScreenProps = PropsWithChildren<{
	scroll?: boolean;
	style?: ViewStyle;
}>;

type ButtonProps = PropsWithChildren<{
	disabled?: boolean;
	onPress?: () => void;
	size?: "default" | "sm";
	variant?: "primary" | "secondary" | "subtle" | "danger";
}>;

type RowButtonProps = {
	disabled?: boolean;
	href?: Href;
	meta?: string;
	onPress?: () => void;
	subtitle?: string;
	title: string;
};

type PillProps = {
	tone?: "default" | "good" | "warning";
	value: string;
};

export function Screen({ children, scroll = true, style }: ScreenProps) {
	if (!scroll) {
		return (
			<SafeAreaView style={styles.safe}>
				<View style={[styles.content, styles.contentFill, style]}>{children}</View>
			</SafeAreaView>
		);
	}

	return (
		<SafeAreaView style={styles.safe}>
			<ScrollView
				alwaysBounceVertical={false}
				contentContainerStyle={[styles.content, style]}
				keyboardShouldPersistTaps="handled"
			>
				{children}
			</ScrollView>
		</SafeAreaView>
	);
}

export function Section({
	children,
	description,
	title,
}: PropsWithChildren<{
	description?: string;
	title?: string;
}>) {
	return (
		<View style={styles.section}>
			{title || description ? (
				<View style={styles.sectionHeader}>
					{title ? <Text style={styles.sectionTitle}>{title}</Text> : null}
					{description ? <Text style={styles.sectionDescription}>{description}</Text> : null}
				</View>
			) : null}
			<View style={styles.sectionBody}>{children}</View>
		</View>
	);
}

// A bordered surface-muted card that stacks rows, mirroring the web list look:
// the card carries the edge, rows stay flat and are separated by hairlines.
export function RowGroup({ children }: PropsWithChildren) {
	const items = Children.toArray(children).filter(Boolean);

	return (
		<View style={styles.rowGroup}>
			{items.map((child, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: static composition order
				<Fragment key={index}>
					{index > 0 ? <View style={styles.rowDivider} /> : null}
					{child}
				</Fragment>
			))}
		</View>
	);
}

// One row inside a RowGroup: label (+ optional description) on the left,
// a muted value and/or a control on the right. Mirrors the web GroupRow,
// so settings facts and toggles read identically across clients.
export function GroupRow({
	children,
	danger,
	description,
	title,
	value,
}: PropsWithChildren<{
	danger?: boolean;
	description?: string;
	title: string;
	value?: string;
}>) {
	return (
		<View style={styles.groupRow}>
			<View style={styles.groupRowText}>
				<Text style={[styles.groupRowTitle, danger ? styles.groupRowTitleDanger : null]}>
					{title}
				</Text>
				{description ? <Text style={styles.groupRowDescription}>{description}</Text> : null}
			</View>
			{value ? (
				<Text numberOfLines={1} style={styles.groupRowValue}>
					{value}
				</Text>
			) : null}
			{children}
		</View>
	);
}

export function Button({
	children,
	disabled,
	onPress,
	size = "default",
	variant = "primary",
}: ButtonProps) {
	return (
		<Pressable
			accessibilityRole="button"
			disabled={disabled}
			onPress={onPress}
			style={({ pressed }) => [
				styles.button,
				size === "sm" ? styles.buttonSm : null,
				variant === "primary" ? styles.buttonPrimary : null,
				variant === "secondary" ? styles.buttonSecondary : null,
				variant === "subtle" ? styles.buttonSubtle : null,
				variant === "danger" ? styles.buttonDanger : null,
				pressed && !disabled ? styles.pressed : null,
				disabled ? styles.disabled : null,
			]}
		>
			<Text
				style={[
					styles.buttonText,
					size === "sm" ? styles.buttonTextSm : null,
					variant === "primary" ? styles.buttonTextPrimary : null,
					variant === "secondary" || variant === "subtle" ? styles.buttonTextSecondary : null,
					variant === "danger" ? styles.buttonTextDanger : null,
				]}
			>
				{children}
			</Text>
		</Pressable>
	);
}

export function RowButton({ disabled, href, meta, onPress, subtitle, title }: RowButtonProps) {
	return (
		<Pressable
			accessibilityRole="button"
			disabled={disabled}
			onPress={() => {
				if (onPress) {
					onPress();
					return;
				}

				if (href) {
					router.push(href);
				}
			}}
			style={({ pressed }) => [
				styles.row,
				pressed && !disabled ? styles.rowPressed : null,
				disabled ? styles.disabled : null,
			]}
		>
			<View style={styles.rowText}>
				<Text numberOfLines={1} style={styles.rowTitle}>
					{title}
				</Text>
				{subtitle ? (
					<Text numberOfLines={2} style={styles.rowSubtitle}>
						{subtitle}
					</Text>
				) : null}
			</View>
			<View style={styles.rowMetaWrap}>
				{meta ? <Text style={styles.rowMeta}>{meta}</Text> : null}
				<Icon color={colors.inkSubtle} name="chevron-right" size={16} />
			</View>
		</Pressable>
	);
}

export function Pill({ tone = "default", value }: PillProps) {
	return (
		<View
			style={[
				styles.pill,
				tone === "good" ? styles.pillGood : null,
				tone === "warning" ? styles.pillWarning : null,
			]}
		>
			<Text
				style={[
					styles.pillText,
					tone === "good" ? styles.pillTextGood : null,
					tone === "warning" ? styles.pillTextWarning : null,
				]}
			>
				{value}
			</Text>
		</View>
	);
}

export function EmptyState({ body, title }: { body: string; title: string }) {
	return (
		<View style={styles.empty}>
			<Text style={styles.emptyTitle}>{title}</Text>
			<Text style={styles.emptyBody}>{body}</Text>
		</View>
	);
}

export function InfoPanel({
	body,
	title,
	tone = "default",
}: {
	body: string;
	title: string;
	tone?: "default" | "warning";
}) {
	return (
		<View style={[styles.infoPanel, tone === "warning" ? styles.infoWarning : null]}>
			<Text style={styles.infoTitle}>{title}</Text>
			<Text style={styles.infoBody}>{body}</Text>
		</View>
	);
}

export function LoadingScreen({ label = "Loading" }: { label?: string }) {
	return (
		<Screen scroll={false} style={styles.centered}>
			<ActivityIndicator color={colors.primary} size="large" />
			<Text style={styles.loadingText}>{label}</Text>
		</Screen>
	);
}

export function detailTextStyle(): TextStyle {
	return styles.detailText;
}

const styles = StyleSheet.create({
	button: {
		alignItems: "center",
		borderColor: "transparent",
		borderRadius: radii.md,
		borderWidth: 1,
		justifyContent: "center",
		minHeight: 48,
		paddingHorizontal: spacing.lg,
		paddingVertical: spacing.sm,
	},
	buttonDanger: {
		backgroundColor: colors.dangerSoft,
	},
	buttonPrimary: {
		backgroundColor: colors.primary,
	},
	buttonSecondary: {
		backgroundColor: colors.surface,
		borderColor: colors.border,
	},
	buttonSubtle: {
		backgroundColor: colors.primarySoft,
	},
	buttonSm: {
		minHeight: 36,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.xs,
	},
	buttonText: {
		...type.body,
		fontFamily: fontFamily.medium,
		flexShrink: 1,
		textAlign: "center",
	},
	buttonTextSm: {
		...type.small,
		fontFamily: fontFamily.medium,
	},
	buttonTextDanger: {
		color: colors.danger,
	},
	buttonTextPrimary: {
		color: colors.primaryForeground,
	},
	buttonTextSecondary: {
		color: colors.ink,
	},
	centered: {
		alignItems: "center",
		gap: spacing.md,
		justifyContent: "center",
	},
	content: {
		gap: spacing.xl,
		padding: spacing.lg,
		paddingBottom: spacing.xl,
	},
	contentFill: {
		flex: 1,
	},
	detailText: {
		...type.small,
		color: colors.inkMuted,
	},
	disabled: {
		opacity: opacity.disabled,
	},
	empty: {
		alignItems: "center",
		gap: spacing.xs,
		paddingHorizontal: spacing.lg,
		paddingVertical: spacing.xl,
	},
	emptyBody: {
		...type.small,
		color: colors.inkSubtle,
		textAlign: "center",
	},
	emptyTitle: {
		...type.body,
		color: colors.ink,
		fontFamily: fontFamily.medium,
		textAlign: "center",
	},
	groupRow: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.md,
		justifyContent: "space-between",
		minHeight: 56,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	groupRowDescription: {
		...type.extrasmall,
		color: colors.inkMuted,
	},
	groupRowText: {
		flex: 1,
		gap: 2,
	},
	groupRowTitle: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	groupRowTitleDanger: {
		color: colors.danger,
	},
	groupRowValue: {
		...type.small,
		color: colors.inkMuted,
		flexShrink: 1,
		textAlign: "right",
	},
	infoBody: {
		...type.small,
		color: colors.inkMuted,
	},
	infoPanel: {
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.lg,
		borderWidth: 1,
		gap: spacing.xs,
		padding: spacing.md,
	},
	infoTitle: {
		...type.body,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
	infoWarning: {
		backgroundColor: colors.warningSoft,
	},
	loadingText: {
		...type.small,
		color: colors.inkMuted,
	},
	pill: {
		alignSelf: "flex-start",
		backgroundColor: colors.surface,
		borderColor: colors.border,
		borderRadius: radii.pill,
		borderWidth: 1,
		paddingHorizontal: spacing.sm,
		paddingVertical: 4,
	},
	pillGood: {
		backgroundColor: colors.positiveSoft,
		borderColor: "transparent",
	},
	pillText: {
		...type.extrasmall,
		color: colors.inkMuted,
	},
	pillTextGood: {
		color: colors.positive,
	},
	pillTextWarning: {
		color: colors.warning,
	},
	pillWarning: {
		backgroundColor: colors.warningSoft,
		borderColor: "transparent",
	},
	pressed: {
		opacity: opacity.pressed,
	},
	row: {
		alignItems: "center",
		flexDirection: "row",
		gap: spacing.md,
		justifyContent: "space-between",
		minHeight: 56,
		paddingHorizontal: spacing.md,
		paddingVertical: spacing.sm,
	},
	rowDivider: {
		backgroundColor: colors.line,
		height: 1,
	},
	rowGroup: {
		backgroundColor: colors.surfaceMuted,
		borderColor: colors.border,
		borderRadius: radii.lg,
		borderWidth: 1,
		overflow: "hidden",
	},
	rowMeta: {
		...type.extrasmall,
		color: colors.inkSubtle,
		textAlign: "right",
	},
	rowMetaWrap: {
		alignItems: "center",
		flexDirection: "row",
		flexShrink: 0,
		gap: spacing.xs,
	},
	rowPressed: {
		backgroundColor: colors.primarySoft,
	},
	rowSubtitle: {
		...type.small,
		color: colors.inkMuted,
	},
	rowText: {
		flex: 1,
		gap: 2,
	},
	rowTitle: {
		...type.body,
		color: colors.ink,
	},
	safe: {
		backgroundColor: colors.background,
		flex: 1,
	},
	section: {
		gap: spacing.sm,
	},
	sectionBody: {
		gap: spacing.sm,
	},
	sectionDescription: {
		...type.extrasmall,
		color: colors.inkMuted,
	},
	// Web PageSection header: calm medium-weight ink, no uppercase shouting.
	sectionHeader: {
		gap: 2,
	},
	sectionTitle: {
		...type.small,
		color: colors.ink,
		fontFamily: fontFamily.medium,
	},
});
