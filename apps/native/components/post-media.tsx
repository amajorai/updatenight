import type { ArticleCard, PostAttachment } from "@updatenight/types";
import { openBrowserAsync } from "expo-web-browser";
import { cn } from "heroui-native";
import { useState } from "react";
import {
	Image,
	Pressable,
	type StyleProp,
	Text,
	View,
	type ViewStyle,
} from "react-native";

import { PhotoViewer } from "@/components/photo-viewer";
import {
	articleUrl,
	photoAlt,
	photoBox,
	photoGroups,
} from "@/lib/post-media";

function PhotoTile({
	className,
	label,
	onBroken,
	onPress,
	photo,
	style,
}: {
	className?: string;
	label: string;
	onBroken: () => void;
	onPress: () => void;
	photo: PostAttachment;
	style?: StyleProp<ViewStyle>;
}) {
	return (
		<Pressable
			accessibilityHint="Opens the photo"
			accessibilityLabel={label}
			accessibilityRole="button"
			className={cn("overflow-hidden bg-surface-secondary", className)}
			onPress={onPress}
			style={style}
		>
			<Image
				accessibilityIgnoresInvertColors
				className="absolute inset-0 size-full"
				onError={onBroken}
				resizeMode="cover"
				source={{ uri: photo.url }}
			/>
		</Pressable>
	);
}

/**
 * The photos of a post: one in its own shape, two to four side by side. The
 * box has its height before anything loads, so the list does not move.
 */
export function PostPhotos({
	author,
	photos,
}: {
	/** The author's name, for the description of photos that have none. */
	author: string;
	photos: readonly PostAttachment[];
}) {
	// A photo that fails to load leaves the post, and the rest take its place.
	const [broken, setBroken] = useState<readonly string[]>([]);
	const [opened, setOpened] = useState<number | null>(null);
	const kept = photos.filter((photo) => !broken.includes(photo.id));
	const [only] = kept;
	if (!only) {
		return null;
	}
	const tile = (photo: PostAttachment) => {
		const index = kept.indexOf(photo);
		return {
			label: photoAlt(photo.alt, index, kept.length, author),
			onBroken: () => setBroken((before) => [...before, photo.id]),
			onPress: () => setOpened(index),
			photo,
		};
	};
	const { groups, stacked } = photoGroups(kept);
	return (
		<>
			{kept.length === 1 ? (
				<PhotoTile
					{...tile(only)}
					className="rounded-xl"
					style={photoBox(only)}
				/>
			) : (
				<View
					className={cn(
						"w-full gap-1 overflow-hidden rounded-xl",
						stacked ? "flex-col" : "flex-row",
					)}
					style={{ aspectRatio: 16 / 9 }}
				>
					{groups.map((group) => (
						<View
							className={cn(
								"min-h-0 min-w-0 flex-1 gap-1",
								stacked ? "flex-row" : "flex-col",
							)}
							key={group[0]?.id}
						>
							{group.map((photo) => (
								<PhotoTile
									{...tile(photo)}
									className="min-h-0 min-w-0 flex-1"
									key={photo.id}
								/>
							))}
						</View>
					))}
				</View>
			)}
			{opened === null ? null : (
				<PhotoViewer
					author={author}
					first={Math.min(opened, kept.length - 1)}
					onClose={() => setOpened(null)}
					photos={kept}
				/>
			)}
		</>
	);
}

/** An article where posts are listed. The whole card opens it on the website. */
export function ArticlePreview({
	article,
	id,
}: {
	article: ArticleCard;
	id: string;
}) {
	const [coverFailed, setCoverFailed] = useState(false);
	return (
		<Pressable
			accessibilityHint="Opens the article on the website"
			accessibilityRole="link"
			android_ripple={{ color: "rgba(127,127,127,0.12)" }}
			className="overflow-hidden rounded-2xl border border-border"
			onPress={() => openBrowserAsync(articleUrl(id))}
		>
			{article.cover && !coverFailed ? (
				<Image
					accessibilityIgnoresInvertColors
					className="w-full bg-surface-secondary"
					onError={() => setCoverFailed(true)}
					resizeMode="cover"
					source={{ uri: article.cover }}
					style={{ aspectRatio: 1.91 }}
				/>
			) : null}
			<View className="gap-1 px-4 py-3.5">
				<Text
					className="font-semibold text-[17px] text-foreground leading-6"
					numberOfLines={3}
				>
					{article.title}
				</Text>
				{article.excerpt ? (
					<Text className="text-muted text-sm leading-5" numberOfLines={3}>
						{article.excerpt}
					</Text>
				) : null}
				<Text className="mt-1 text-muted text-xs">
					Article · {article.readingMinutes} min read
				</Text>
			</View>
		</Pressable>
	);
}
