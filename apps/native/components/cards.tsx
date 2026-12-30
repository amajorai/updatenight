import { Ionicons } from "@expo/vector-icons";
import { entryPagePath } from "@updatenight/types/entry-path";
import { type Href, router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { memo } from "react";
import { Image, Pressable, Share, Text, View } from "react-native";

import { LikeButton, ReplyCount } from "@/components/like-button";
import { ArticlePreview, PostPhotos } from "@/components/post-media";
import { Avatar, Badge } from "@/components/ui";
import type { Entry } from "@/lib/api";
import {
	type CommunityPost,
	type FeedStory,
	type ItemReaction,
	setItemLike,
	setPostLike,
} from "@/lib/community-api";
import { compactNumber, kindLabel, pricingLabel, timeAgo } from "@/lib/format";
import { articlePath } from "@/lib/post-media";
import { postWords } from "@/lib/post-words";
import { SITE_URL } from "@/lib/site";

/** Opens the phone's share sheet with a page of Update Night. */
export function sharePage(path: string, title: string) {
	const url = `${SITE_URL}${path}`;
	Share.share({ message: `${title}\n${url}`, url, title }).catch(() => {
		// The person closed the share sheet.
	});
}

export function ShareButton({ path, title }: { path: string; title: string }) {
	const muted = useThemeColor("muted");
	return (
		<Pressable
			accessibilityLabel="Share"
			accessibilityRole="button"
			className="flex-row items-center gap-1.5 py-1 pr-2"
			hitSlop={8}
			onPress={() => sharePage(path, title)}
		>
			<Ionicons color={muted} name="share-outline" size={18} />
		</Pressable>
	);
}

export function entryHref(entry: Pick<Entry, "kind" | "slug">): Href {
	return `/entry/${entry.kind}/${encodeURIComponent(entry.slug)}` as Href;
}

export function entryWebPath(entry: Pick<Entry, "kind" | "slug">): string {
	return entryPagePath(entry) ?? "/directory";
}

/** A community post in the feed or a thread. */
export const PostCard = memo(function PostCard({
	post,
	pressable = true,
}: {
	post: CommunityPost;
	pressable?: boolean;
}) {
	const open = () => router.push(`/post/${post.id}` as Href);
	if (post.gone) {
		return (
			<View className="px-4 py-4">
				<Text className="text-muted text-sm italic">
					{post.gone === "deleted"
						? "This post was deleted."
						: "This post is not available."}
				</Text>
			</View>
		);
	}
	const { article } = post;
	const body = (
		<View className="gap-2 px-4 py-4">
			<View className="flex-row items-center gap-2">
				<Avatar name={post.author.name} size={32} />
				<View className="min-w-0 flex-1">
					<Text
						className="font-semibold text-foreground text-sm"
						numberOfLines={1}
					>
						{post.author.name}
					</Text>
					<Text className="text-muted text-xs" numberOfLines={1}>
						@{post.author.handle} · {timeAgo(post.createdAt)}
					</Text>
				</View>
			</View>
			{article ? (
				// The body of an article only repeats the words of its card.
				<ArticlePreview article={article} id={post.id} />
			) : (
				<PostPhotos
					author={post.author.name}
					photos={post.attachments ?? []}
				/>
			)}
			{article || !post.body ? null : (
				<Text
					className="text-[15px] text-foreground leading-[22px]"
					numberOfLines={pressable ? 8 : undefined}
					selectable={!pressable}
				>
					{postWords(post.body)}
				</Text>
			)}
			{post.tags.length > 0 ? (
				<View className="flex-row flex-wrap gap-1.5">
					{post.tags.slice(0, 4).map((tag) => (
						<Text className="text-muted text-xs" key={tag}>
							#{tag}
						</Text>
					))}
				</View>
			) : null}
			<View className="flex-row items-center gap-4">
				<LikeButton
					count={post.likeCount}
					label="Like this post"
					liked={post.liked}
					onToggle={(liked) => setPostLike(post.id, liked)}
				/>
				<ReplyCount
					count={post.replyCount}
					onPress={pressable ? open : undefined}
				/>
				<ShareButton
					path={article ? articlePath(post.id) : `/posts/${post.id}`}
					title={article?.title ?? `Post by ${post.author.name}`}
				/>
			</View>
		</View>
	);
	if (!pressable) {
		return body;
	}
	return (
		<Pressable
			accessibilityHint="Opens the post"
			android_ripple={{ color: "rgba(127,127,127,0.12)" }}
			onPress={open}
		>
			{body}
		</Pressable>
	);
});

/** A news story in the feed, as the web home shows it. */
export const StoryCard = memo(function StoryCard({
	story,
	reaction,
}: {
	story: FeedStory;
	reaction?: ItemReaction;
}) {
	const open = () => router.push(`/news/${story._id}` as Href);
	const outlet = story.outlet?.name ?? story.sourceName ?? "News";
	return (
		<Pressable
			accessibilityHint="Opens the story"
			android_ripple={{ color: "rgba(127,127,127,0.12)" }}
			onPress={open}
		>
			<View className="gap-2 px-4 py-4">
				<View className="flex-row items-center gap-2">
					<Avatar name={outlet} square size={20} uri={story.outlet?.logo} />
					<Text
						className="shrink font-medium text-foreground text-sm"
						numberOfLines={1}
					>
						{outlet}
					</Text>
					<Badge>News</Badge>
					<Text className="text-muted text-xs">{timeAgo(story.postedAt)}</Text>
				</View>
				<Text className="font-semibold text-base text-foreground leading-[22px]">
					{story.title}
				</Text>
				{story.summary ? (
					<Text className="text-muted text-sm leading-5" numberOfLines={3}>
						{story.summary}
					</Text>
				) : null}
				{story.image ? (
					<Image
						accessibilityIgnoresInvertColors
						className="mt-1 w-full rounded-lg bg-surface-secondary"
						resizeMode="cover"
						source={{ uri: story.image }}
						style={{ aspectRatio: 1.91 }}
					/>
				) : null}
				<View className="flex-row items-center gap-4">
					<LikeButton
						count={reaction?.likeCount ?? 0}
						label="Like this story"
						liked={reaction?.liked ?? false}
						onToggle={(liked) => setItemLike("news", story._id, liked)}
					/>
					<ReplyCount count={reaction?.replyCount ?? 0} onPress={open} />
					<ShareButton path={`/news/${story._id}`} title={story.title} />
				</View>
			</View>
		</Pressable>
	);
});

type EntryRowFields = Pick<
	Entry,
	"brand" | "github" | "kind" | "name" | "pricing" | "slug" | "tagline"
> & { ogImage?: string };

/** A tool, skill or MCP server in a list: logo, name, line, stars. */
export const EntryRow = memo(function EntryRow({
	entry,
	trailing,
}: {
	entry: EntryRowFields;
	trailing?: string;
}) {
	const muted = useThemeColor("muted");
	const stars = entry.github?.stars;
	const pricing = pricingLabel(entry.pricing);
	return (
		<Pressable
			accessibilityHint={`Opens the ${kindLabel(entry.kind).toLowerCase()}`}
			android_ripple={{ color: "rgba(127,127,127,0.12)" }}
			onPress={() => router.push(entryHref(entry))}
		>
			<View className="flex-row gap-3 px-4 py-3.5">
				<Avatar
					name={entry.brand?.name ?? entry.name}
					square
					size={44}
					uri={entry.brand?.logo}
				/>
				<View className="min-w-0 flex-1 gap-0.5">
					<View className="flex-row items-center gap-2">
						<Text
							className="shrink font-semibold text-[15px] text-foreground"
							numberOfLines={1}
						>
							{entry.name}
						</Text>
						{entry.brand?.verified ? (
							<Ionicons
								accessibilityLabel="Verified maker"
								color={muted}
								name="checkmark-circle"
								size={14}
							/>
						) : null}
					</View>
					<Text className="text-muted text-sm leading-5" numberOfLines={2}>
						{entry.tagline}
					</Text>
					<View className="mt-1 flex-row flex-wrap items-center gap-2">
						<Badge>{kindLabel(entry.kind)}</Badge>
						{pricing ? <Badge>{pricing}</Badge> : null}
						{typeof stars === "number" && stars > 0 ? (
							<View className="flex-row items-center gap-1">
								<Ionicons color={muted} name="star-outline" size={12} />
								<Text className="text-muted text-xs">
									{compactNumber(stars)}
								</Text>
							</View>
						) : null}
						{trailing ? (
							<Text className="text-muted text-xs">{trailing}</Text>
						) : null}
					</View>
				</View>
			</View>
		</Pressable>
	);
});
