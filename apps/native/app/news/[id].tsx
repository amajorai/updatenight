import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Button } from "heroui-native";
import { Image, RefreshControl, ScrollView, Text, View } from "react-native";

import { LikeButton, ReplyCount } from "@/components/like-button";
import { Replies } from "@/components/replies";
import { ShareButton } from "@/components/share-button";
import { Avatar, Badge, ErrorState, LoadingState } from "@/components/ui";
import { getNewsStory } from "@/lib/api";
import {
	getItemReplies,
	getReactions,
	reactionKey,
	setItemLike,
} from "@/lib/community-api";
import { hostOf, timeAgo } from "@/lib/format";

export default function NewsStoryScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const queryClient = useQueryClient();
	const story = useQuery({
		queryKey: ["news", id],
		queryFn: () => getNewsStory(id),
		enabled: Boolean(id),
	});
	const key = reactionKey("news", id);
	const reaction = useQuery({
		queryKey: ["reactions", key],
		queryFn: () => getReactions([key]).then((all) => all[key] ?? null),
		enabled: Boolean(id),
	});

	if (story.isPending) {
		return <LoadingState />;
	}
	if (story.isLoadingError) {
		return <ErrorState error={story.error} onRetry={() => story.refetch()} />;
	}

	const item = story.data;
	const outlet = item.outlet?.name ?? item.sourceName ?? hostOf(item.sourceUrl);
	const counts = reaction.data;

	return (
		<>
			<Stack.Screen options={{ title: outlet || "Story" }} />
			<ScrollView
				className="flex-1 bg-background"
				refreshControl={
					<RefreshControl
						onRefresh={() => {
							story.refetch();
							reaction.refetch();
							queryClient.invalidateQueries({
								queryKey: ["replies", "news", id],
							});
						}}
						refreshing={story.isRefetching}
					/>
				}
			>
				<View className="gap-3 px-4 pt-4 pb-4">
					<View className="flex-row items-center gap-2">
						<Avatar name={outlet} square size={22} uri={item.outlet?.logo} />
						<Text
							className="shrink font-medium text-foreground text-sm"
							numberOfLines={1}
						>
							{outlet}
						</Text>
						<Badge>News</Badge>
						<Text className="text-muted text-xs">{timeAgo(item.postedAt)}</Text>
					</View>
					<Text
						className="font-bold text-2xl text-foreground leading-8"
						selectable
					>
						{item.title}
					</Text>
					{item.image ? (
						<Image
							accessibilityIgnoresInvertColors
							className="w-full rounded-lg bg-surface-secondary"
							resizeMode="cover"
							source={{ uri: item.image }}
							style={{ aspectRatio: 1.91 }}
						/>
					) : null}
					{item.summary ? (
						<Text className="text-[15px] text-foreground leading-6" selectable>
							{item.summary}
						</Text>
					) : null}
					{item.whyItMatters ? (
						<View className="gap-1 rounded-lg bg-surface-secondary p-3">
							<Text className="font-semibold text-foreground text-sm">
								Why it matters
							</Text>
							<Text className="text-foreground text-sm leading-5" selectable>
								{item.whyItMatters}
							</Text>
						</View>
					) : null}
					{item.keyTakeaways && item.keyTakeaways.length > 0 ? (
						<View className="gap-1.5">
							<Text className="font-semibold text-foreground text-sm">
								Key points
							</Text>
							{item.keyTakeaways.map((point) => (
								<View className="flex-row gap-2" key={point}>
									<Text className="text-muted text-sm">•</Text>
									<Text className="flex-1 text-foreground text-sm leading-5">
										{point}
									</Text>
								</View>
							))}
						</View>
					) : null}
					<Button
						className="mt-1 rounded-lg"
						onPress={() => WebBrowser.openBrowserAsync(item.sourceUrl)}
						variant="outline"
					>
						<Button.Label>
							Read at {hostOf(item.sourceUrl) || "the source"}
						</Button.Label>
					</Button>
					<View className="flex-row items-center gap-4">
						<LikeButton
							count={counts?.likeCount ?? 0}
							label="Like this story"
							liked={counts?.liked ?? false}
							onToggle={(liked) => setItemLike("news", id, liked)}
						/>
						<ReplyCount count={counts?.replyCount ?? 0} />
						<ShareButton path={`/news/${id}`} title={item.title} />
					</View>
				</View>
				<Replies
					fetchPage={(page) =>
						getItemReplies("news", id, page).then((result) => result.replies)
					}
					queryKey={["news", id]}
				/>
			</ScrollView>
		</>
	);
}
