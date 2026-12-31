import { Ionicons } from "@expo/vector-icons";
import type { PostReaction } from "@updatenight/types/reactions";
import { cn, useThemeColor } from "heroui-native";
import type { Ref } from "react";
import { Pressable, Text, View } from "react-native";

import { HoldButton } from "@/components/hold-button";
import { Heart, ReplyCount } from "@/components/like-button";
import { ShareButton } from "@/components/share-button";
import type { CommunityPost } from "@/lib/community-api";
import { compactNumber } from "@/lib/format";
import { articlePath } from "@/lib/post-media";
import { chipWords } from "@/lib/post-reactions";
import type { Like } from "@/lib/use-like";

/** With its height of 28 a finger still has 44. */
const CHIP_SLOP = { bottom: 8, left: 2, right: 2, top: 8 };

/** An emoji with its count. A tap toggles the person's own, a hold names. */
function ReactionChip({
	onNames,
	onToggle,
	reaction,
}: {
	onNames: () => void;
	onToggle: () => void;
	reaction: PostReaction;
}) {
	const { count, emoji, mine } = reaction;
	return (
		<HoldButton
			accessibilityLabel={chipWords(reaction)}
			accessibilityState={{ selected: mine }}
			className={cn(
				"h-7 flex-row items-center gap-1 rounded-full border px-2",
				mine ? "border-foreground bg-surface-secondary" : "border-border",
			)}
			hitSlop={CHIP_SLOP}
			holdLabel="See who reacted"
			onHold={onNames}
			onPress={onToggle}
		>
			<Text allowFontScaling={false} className="text-sm">
				{emoji}
			</Text>
			<Text
				className={cn(
					"font-medium text-xs",
					mine ? "text-foreground" : "text-muted",
				)}
			>
				{compactNumber(count)}
			</Text>
		</HoldButton>
	);
}

/** The row under a post: heart, reactions, replies and share. */
export function PostActions({
	heartRef,
	like,
	onNames,
	onReact,
	onReplies,
	onTray,
	post,
}: {
	heartRef: Ref<View>;
	like: Like;
	/** Opens who reacted, with the held emoji first. */
	onNames: (emoji?: string) => void;
	onReact: (emoji: string, on: boolean) => void;
	/** Opens the page of the post; left out on that page itself. */
	onReplies?: () => void;
	onTray: () => void;
	post: CommunityPost;
}) {
	const muted = useThemeColor("muted");
	// Missing when the author turned reactions off.
	const { article, reactions } = post;
	return (
		<View className="gap-1">
			<View className="flex-row flex-wrap items-center gap-x-3 gap-y-3">
				<Heart
					label="Like this post"
					like={like}
					onHold={reactions ? onTray : undefined}
					ref={heartRef}
				/>
				{reactions?.map((reaction) => (
					<ReactionChip
						key={reaction.emoji}
						onNames={() => onNames(reaction.emoji)}
						onToggle={() => onReact(reaction.emoji, !reaction.mine)}
						reaction={reaction}
					/>
				))}
				{reactions ? (
					<Pressable
						accessibilityLabel="Add reaction"
						accessibilityRole="button"
						className="py-1 pr-2"
						hitSlop={8}
						onPress={onTray}
					>
						<Ionicons color={muted} name="happy-outline" size={18} />
					</Pressable>
				) : null}
				<ReplyCount count={post.replyCount} onPress={onReplies} />
				<ShareButton
					path={article ? articlePath(post.id) : `/posts/${post.id}`}
					title={article?.title ?? `Post by ${post.author.name}`}
				/>
			</View>
			{reactions && reactions.length > 0 && !onReplies ? (
				<Pressable
					accessibilityRole="button"
					className="h-11 justify-center self-start pr-4"
					onPress={() => onNames()}
				>
					<Text className="font-medium text-muted text-sm">
						See who reacted
					</Text>
				</Pressable>
			) : null}
		</View>
	);
}
