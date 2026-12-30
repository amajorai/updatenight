import { Ionicons } from "@expo/vector-icons";
import type { PostAttachment } from "@updatenight/types";
import { useState } from "react";
import {
	FlatList,
	Image,
	Modal,
	Pressable,
	Text,
	useWindowDimensions,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { photoAlt } from "@/lib/post-media";

/** The photos of a post over the whole screen, one at a time. */
export function PhotoViewer({
	author,
	first,
	onClose,
	photos,
}: {
	author: string;
	/** The place of the photo that was tapped. */
	first: number;
	onClose: () => void;
	photos: readonly PostAttachment[];
}) {
	const { height, width } = useWindowDimensions();
	const insets = useSafeAreaInsets();
	const [index, setIndex] = useState(first);
	const caption = photos[index]?.alt.trim();
	return (
		<Modal
			animationType="fade"
			navigationBarTranslucent
			onRequestClose={onClose}
			statusBarTranslucent
			visible
		>
			<View className="flex-1 bg-black">
				<FlatList
					data={photos}
					getItemLayout={(_data, position) => ({
						index: position,
						length: width,
						offset: width * position,
					})}
					horizontal
					initialScrollIndex={first}
					keyExtractor={(photo) => photo.id}
					onScroll={(event) => {
						const at = Math.round(event.nativeEvent.contentOffset.x / width);
						setIndex(Math.min(Math.max(at, 0), photos.length - 1));
					}}
					pagingEnabled
					renderItem={({ index: position, item }) => (
						<Image
							accessibilityIgnoresInvertColors
							accessibilityLabel={photoAlt(
								item.alt,
								position,
								photos.length,
								author,
							)}
							accessible
							resizeMode="contain"
							source={{ uri: item.url }}
							style={{ height, width }}
						/>
					)}
					scrollEventThrottle={32}
					showsHorizontalScrollIndicator={false}
				/>
				<View
					className="absolute inset-x-0 top-0 flex-row items-center justify-between px-2"
					pointerEvents="box-none"
					style={{ paddingTop: insets.top + 4 }}
				>
					<Pressable
						accessibilityLabel="Close"
						accessibilityRole="button"
						className="size-11 items-center justify-center rounded-full bg-black/60"
						onPress={onClose}
					>
						<Ionicons color="#ffffff" name="close" size={24} />
					</Pressable>
					{photos.length > 1 ? (
						<Text className="mr-2 rounded-full bg-black/60 px-3 py-1 text-sm text-white">
							{index + 1} of {photos.length}
						</Text>
					) : null}
				</View>
				{caption ? (
					<View
						className="absolute inset-x-0 bottom-0 bg-black/60 px-4 pt-3"
						pointerEvents="none"
						style={{ paddingBottom: insets.bottom + 12 }}
					>
						<Text className="text-sm text-white leading-5" numberOfLines={4}>
							{caption}
						</Text>
					</View>
				) : null}
			</View>
		</Modal>
	);
}
