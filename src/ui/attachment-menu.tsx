import { type MenuAction, MenuView } from "@react-native-menu/menu";
import type { ReactElement } from "react";
import { Platform, View } from "react-native";

import type { AttachmentChoice } from "./attachment-sheet";

// Native pull-down menu anchored to its trigger (the composer "+"). On iOS this
// is a UIMenu — it adopts the system Liquid Glass material on iOS 26 and shows
// SF Symbol icons; on Android it is a Material popup menu. Both render fully
// natively, so there is no JS-drawn fallback. Icons are iOS-only because the
// `image` field maps to SF Symbols there and to bundled drawables on Android.
const actions: MenuAction[] = [
	{
		id: "photo",
		title: "Choose from Photo Library",
		...(Platform.OS === "ios" ? { image: "photo.on.rectangle" } : {}),
	},
	{
		id: "camera",
		title: "Take Photo",
		...(Platform.OS === "ios" ? { image: "camera" } : {}),
	},
];

// Wrap the trigger element (e.g. the "+" IconButton); selecting an item calls
// `onChoose` with the matching attachment source. When `disabled`, the trigger
// renders as-is with no menu attached.
export function AttachmentMenu({
	children,
	disabled = false,
	onChoose,
}: {
	children: ReactElement;
	disabled?: boolean;
	onChoose: (choice: AttachmentChoice) => void;
}) {
	if (disabled) {
		return children;
	}

	return (
		<MenuView
			actions={actions}
			onPressAction={({ nativeEvent }) => onChoose(nativeEvent.event as AttachmentChoice)}
		>
			{/* The trigger is non-interactive so the tap reaches the native menu
			    rather than being captured by the inner Pressable. */}
			<View pointerEvents="none">{children}</View>
		</MenuView>
	);
}
