import { Ionicons } from "@expo/vector-icons";
import { type Href, router } from "expo-router";
import { useThemeColor } from "heroui-native";
import { memo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { PostActions } from "@/components/post-actions";
import { ArticlePreview, PostPhotos } from "@/components/post-media";
import { type Panel, PostPanel } from "@/components/post-panel";
import { Avatar } from "@/components/ui";
import type { CommunityPost } from "@/lib/community-api";
import { timeAgo } from "@/lib/format";
import { isLikeEmoji } from "@/lib/post-reactions";
import { postWords } from "@/lib/post-words";
import { useLike } from "@/lib/use-like";
import { useOwnHandle } from "@/lib/use-own-handle";
import { useReact, useSavePostLike } from "@/lib/use-post-reactions";
import { useSignInFirst } from "@/lib/use-sign-in-first";

function PostHeader({
	onOptions,
	post,
}: {
	/** Only for the author. */
	onOptions?: () => void;
	post: CommunityPost;
}) {
	const muted = useThemeColor("muted");
	return (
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
			{onOptions ? (
				<Pressable
					accessibilityLabel="Post options"
					accessibilityRole="button"
					className="-my-1.5 -mr-3 size-11 items-center justify-center"
					onPress={onOptions}
				>
					<Ionicons color={muted} name="ellipsis-horizontal" size={20} />
				</Pressable>
			) : null}
		</View>
	);
}

function PostContent({ post, whole }: { post: CommunityPost; whole: boolean }) {
	const { article } = post;
	return (
		<>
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
					numberOfLines={whole ? undefined : 8}
					selectable={whole}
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
		</>
	);
}

function LivePost({
	post,
	pressable,
}: {
	post: CommunityPost;
	pressable: boolean;
}) {
	const heart = useRef<View>(null);
	const [panel, setPanel] = useState<Panel | null>(null);
	const ownHandle = useOwnHandle();
	const signInFirst = useSignInFirst();
	const react = useReact(post.id);
	const savePostLike = useSavePostLike(post.id);
	const like = useLike({
		count: post.likeCount,
		liked: post.liked,
		onToggle: savePostLike,
	});

	const open = () => router.push(`/post/${post.id}` as Href);
	const canChange =
		post.type !== "reply" &&
		ownHandle?.toLowerCase() === post.author.handle.toLowerCase();

	const openTray = () => {
		if (signInFirst()) {
			heart.current?.measureInWindow((x, y, width, height) =>
				setPanel({ anchor: { height, width, x, y }, kind: "tray" }),
			);
		}
	};
	const choose = (emoji: string, on: boolean) => {
		// Closed first: a message about a problem shows under the panel.
		setPanel(null);
		if (isLikeEmoji(emoji)) {
			like.set(on);
		} else if (signInFirst()) {
			react(post.reactions ?? [], emoji, on);
		}
	};

	const card = (
		<View className="gap-2 px-4 py-4">
			<PostHeader
				onOptions={canChange ? () => setPanel({ kind: "options" }) : undefined}
				post={post}
			/>
			<PostContent post={post} whole={!pressable} />
			<PostActions
				heartRef={heart}
				like={like}
				onNames={(emoji) => setPanel({ emoji, kind: "people" })}
				onReact={choose}
				onReplies={pressable ? open : undefined}
				onTray={openTray}
				post={post}
			/>
		</View>
	);
	return (
		<>
			{pressable ? (
				<Pressable
					accessibilityHint="Opens the post"
					android_ripple={{ color: "rgba(127,127,127,0.12)" }}
					onPress={open}
				>
					{card}
				</Pressable>
			) : (
				card
			)}
			{/* Beside the card: a tap in the panel must not open the post. */}
			{panel ? (
				<PostPanel
					liked={like.liked}
					onChange={setPanel}
					onChoose={choose}
					panel={panel}
					post={post}
				/>
			) : null}
		</>
	);
}

/** A community post in the feed or a thread. */
export const PostCard = memo(function PostCard({
	post,
	pressable = true,
}: {
	post: CommunityPost;
	pressable?: boolean;
}) {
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
	return <LivePost post={post} pressable={pressable} />;
});
