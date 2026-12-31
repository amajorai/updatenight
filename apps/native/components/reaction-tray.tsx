import { Ionicons } from "@expo/vector-icons";
import {
	LIKE_EMOJI,
	type PostReaction,
	QUICK_REACTIONS,
} from "@updatenight/types/reactions";
import { cn, useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { hasReaction } from "@/lib/post-reactions";
import {
	type Anchor,
	TOUCH_SIZE,
	TRAY_PADDING,
	trayPlace,
} from "@/lib/tray-place";

const LINE = 1;

function TrayButton({
	children,
	label,
	onPress,
	selected,
}: {
	children: ReactNode;
	label: string;
	onPress: () => void;
	selected?: boolean;
}) {
	return (
		<Pressable
			accessibilityLabel={label}
			accessibilityRole="button"
			accessibilityState={{ selected }}
			className={cn(
				"items-center justify-center rounded-full active:bg-surface-secondary",
				selected && "bg-surface-secondary",
			)}
			onPress={onPress}
			style={{ height: TOUCH_SIZE, width: TOUCH_SIZE }}
		>
			{children}
		</Pressable>
	);
}

/** The quick reactions over the heart, inside a Modal over the whole screen. */
export function ReactionTray({
	anchor,
	liked,
	onChoose,
	onClose,
	onMore,
	reactions,
}: {
	/** Where the heart is on the screen. */
	anchor: Anchor;
	liked: boolean;
	onChoose: (emoji: string, on: boolean) => void;
	onClose: () => void;
	onMore: () => void;
	reactions: readonly PostReaction[];
}) {
	const screen = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const foreground = useThemeColor("foreground");
	const place = trayPlace({
		anchor,
		// The heart before them and the plus after them.
		buttons: QUICK_REACTIONS.length + 2,
		insets,
		screen,
	});
	return (
		<View className="flex-1">
			<Pressable
				accessibilityLabel="Close reactions"
				accessibilityRole="button"
				className="absolute inset-0"
				onPress={onClose}
			/>
			<View
				className="absolute flex-row flex-wrap rounded-[26px] border border-border bg-background shadow-lg"
				style={{ ...place, borderWidth: LINE, padding: TRAY_PADDING - LINE }}
			>
				<TrayButton
					label={liked ? "Take back your like" : "Like"}
					onPress={() => onChoose(LIKE_EMOJI, !liked)}
					selected={liked}
				>
					<Text allowFontScaling={false} className="text-2xl">
						{LIKE_EMOJI}
					</Text>
				</TrayButton>
				{QUICK_REACTIONS.map((emoji) => {
					const mine = hasReaction(reactions, emoji);
					return (
						<TrayButton
							key={emoji}
							label={mine ? `Take back ${emoji}` : `React with ${emoji}`}
							onPress={() => onChoose(emoji, !mine)}
							selected={mine}
						>
							<Text allowFontScaling={false} className="text-2xl">
								{emoji}
							</Text>
						</TrayButton>
					);
				})}
				<TrayButton label="More emoji" onPress={onMore}>
					<Ionicons color={foreground} name="add" size={26} />
				</TrayButton>
			</View>
		</View>
	);
}
