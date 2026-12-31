import { Ionicons } from "@expo/vector-icons";
import { cn, useThemeColor } from "heroui-native";
import type { ReactNode } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * A panel on the bottom half of the screen, inside a Modal. It moves up with
 * the keyboard and closes with a tap above it.
 */
export function BottomSheet({
	children,
	onClose,
	tall = false,
	title,
}: {
	children: ReactNode;
	onClose: () => void;
	/** Always half the screen, for a list that is still loading. */
	tall?: boolean;
	title: string;
}) {
	const { height } = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const foreground = useThemeColor("foreground");
	const half = Math.round(height / 2);
	return (
		<KeyboardAvoidingView
			behavior="padding"
			style={{ flex: 1, justifyContent: "flex-end" }}
		>
			{/* The Close button does the same for a screen reader. */}
			<Pressable
				accessible={false}
				className="absolute inset-0 bg-black/40"
				importantForAccessibility="no"
				onPress={onClose}
			/>
			<View
				className={cn(
					"w-full max-w-[560px] shrink self-center overflow-hidden",
					"rounded-t-2xl border border-border border-b-0 bg-background",
				)}
				style={{
					maxHeight: half,
					paddingBottom: insets.bottom,
					...(tall ? { height: half } : {}),
				}}
			>
				<View className="flex-row items-center pl-4">
					<Text
						accessibilityRole="header"
						className="flex-1 font-semibold text-base text-foreground"
						numberOfLines={1}
					>
						{title}
					</Text>
					<Pressable
						accessibilityLabel="Close"
						accessibilityRole="button"
						className="size-11 items-center justify-center"
						onPress={onClose}
					>
						<Ionicons color={foreground} name="close" size={22} />
					</Pressable>
				</View>
				{children}
			</View>
		</KeyboardAvoidingView>
	);
}
