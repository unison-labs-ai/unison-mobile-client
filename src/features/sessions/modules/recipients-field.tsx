import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { Icon } from "../../../ui/icons";
import { colors, opacity, radii, spacing } from "../../../ui/theme";
import { type } from "../../../ui/typography";

// Gmail-style recipient fields for the email module, ported from the web
// RecipientsSection for touch: each address is a chip with a remove button;
// typing an address + comma/Enter/blur commits it. Values stay comma-joined
// strings so the field plugs straight into EmailFields. Cc/Bcc stay hidden
// until tapped (or until they already hold a value). No contact autocomplete.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function split(value: string): string[] {
	return value
		.split(",")
		.map((entry) => entry.trim())
		.filter((entry) => entry.length > 0);
}

function RecipientRow({
	label,
	onChange,
	placeholder,
	trailing,
	value,
}: {
	label: string;
	onChange: (value: string) => void;
	placeholder?: string;
	trailing?: React.ReactNode;
	value: string;
}) {
	const recipients = split(value);
	const [draft, setDraft] = useState("");

	function commit(text: string) {
		const cleaned = text.replace(/,+$/, "").trim();
		setDraft("");
		if (cleaned) {
			onChange([...recipients, cleaned].join(", "));
		}
	}

	function removeAt(index: number) {
		onChange(recipients.filter((_, current) => current !== index).join(", "));
	}

	return (
		<View style={styles.row}>
			<Text style={styles.label}>{label}</Text>
			<View style={styles.chips}>
				{recipients.map((recipient, index) => {
					const valid = EMAIL_RE.test(recipient);
					return (
						<View
							// biome-ignore lint/suspicious/noArrayIndexKey: index disambiguates duplicate addresses
							key={`${recipient}:${index}`}
							style={[styles.chip, valid ? null : styles.chipInvalid]}
						>
							<Text numberOfLines={1} style={styles.chipText}>
								{recipient}
							</Text>
							<Pressable
								accessibilityLabel={`Remove ${recipient}`}
								hitSlop={8}
								onPress={() => removeAt(index)}
								style={({ pressed }) => (pressed ? styles.chipRemovePressed : undefined)}
							>
								<Icon color={colors.inkSubtle} name="close" size={13} />
							</Pressable>
						</View>
					);
				})}
				<TextInput
					autoCapitalize="none"
					autoCorrect={false}
					blurOnSubmit={false}
					keyboardType="email-address"
					onBlur={() => commit(draft)}
					onChangeText={(next) => {
						if (next.endsWith(",") || next.endsWith(" ")) {
							commit(next);
						} else {
							setDraft(next);
						}
					}}
					onSubmitEditing={() => commit(draft)}
					placeholder={recipients.length === 0 ? placeholder : ""}
					placeholderTextColor={colors.inkSubtle}
					style={styles.input}
					value={draft}
				/>
			</View>
			{trailing ? <View style={styles.trailing}>{trailing}</View> : null}
		</View>
	);
}

function ToggleButton({ children, onPress }: { children: string; onPress: () => void }) {
	return (
		<Pressable hitSlop={6} onPress={onPress}>
			{({ pressed }) => (
				<Text style={[styles.toggle, pressed ? styles.togglePressed : null]}>{children}</Text>
			)}
		</Pressable>
	);
}

export function RecipientsSection({
	bcc,
	cc,
	onChange,
	to,
}: {
	bcc: string;
	cc: string;
	onChange: (field: "bcc" | "cc" | "to", value: string) => void;
	to: string;
}) {
	const [showCc, setShowCc] = useState(() => cc.trim().length > 0);
	const [showBcc, setShowBcc] = useState(() => bcc.trim().length > 0);

	const ccVisible = showCc || cc.trim().length > 0;
	const bccVisible = showBcc || bcc.trim().length > 0;

	return (
		<View>
			<RecipientRow
				label="To"
				onChange={(value) => onChange("to", value)}
				placeholder="Recipients"
				trailing={
					ccVisible && bccVisible ? null : (
						<View style={styles.toggles}>
							{ccVisible ? null : <ToggleButton onPress={() => setShowCc(true)}>Cc</ToggleButton>}
							{bccVisible ? null : (
								<ToggleButton onPress={() => setShowBcc(true)}>Bcc</ToggleButton>
							)}
						</View>
					)
				}
				value={to}
			/>
			{ccVisible ? (
				<RecipientRow label="Cc" onChange={(value) => onChange("cc", value)} value={cc} />
			) : null}
			{bccVisible ? (
				<RecipientRow label="Bcc" onChange={(value) => onChange("bcc", value)} value={bcc} />
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	chip: {
		alignItems: "center",
		backgroundColor: colors.surface,
		borderColor: colors.border,
		borderRadius: radii.pill,
		borderWidth: 1,
		flexDirection: "row",
		gap: spacing.xs,
		maxWidth: "100%",
		paddingHorizontal: spacing.sm,
		paddingVertical: 3,
	},
	chipInvalid: {
		backgroundColor: colors.dangerSoft,
		borderColor: colors.danger,
	},
	chipRemovePressed: {
		opacity: opacity.pressed,
	},
	chipText: {
		...type.small,
		color: colors.ink,
		flexShrink: 1,
	},
	chips: {
		alignItems: "center",
		flex: 1,
		flexDirection: "row",
		flexWrap: "wrap",
		gap: spacing.xs,
	},
	input: {
		...type.body,
		color: colors.ink,
		flexGrow: 1,
		minWidth: 120,
		paddingVertical: 2,
	},
	label: {
		...type.small,
		color: colors.inkSubtle,
		paddingTop: 6,
		width: 28,
	},
	row: {
		alignItems: "flex-start",
		flexDirection: "row",
		gap: spacing.sm,
		minHeight: 34,
		paddingVertical: 3,
	},
	toggle: {
		...type.small,
		color: colors.inkSubtle,
	},
	togglePressed: {
		color: colors.ink,
	},
	toggles: {
		flexDirection: "row",
		gap: spacing.sm,
		paddingTop: 6,
	},
	trailing: {
		flexShrink: 0,
	},
});
