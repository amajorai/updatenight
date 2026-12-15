import { useQuery } from "@tanstack/react-query";
import { type Href, router, useLocalSearchParams } from "expo-router";
import {
	Pressable,
	RefreshControl,
	ScrollView,
	Text,
	View,
} from "react-native";

import { PostCard } from "@/components/cards";
import { Replies } from "@/components/replies";
import { ErrorState, LoadingState, RowSeparator } from "@/components/ui";
import { getPostReplies, getPostThread } from "@/lib/community-api";

export default function PostScreen() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const thread = useQuery({
		queryKey: ["post", id],
		queryFn: () => getPostThread(id),
		enabled: Boolean(id),
	});

	if (thread.isPending) {
		return <LoadingState />;
	}
	if (thread.isError) {
		return <ErrorState error={thread.error} onRetry={() => thread.refetch()} />;
	}

	const { ancestors, item, post } = thread.data;
	const itemHref: Href | null = item
		? item.target.itemType === "news"
			? (`/news/${item.target.itemId}` as Href)
			: item.kind
				? (`/entry/${item.kind}/${item.path.split("/").pop() ?? ""}` as Href)
				: null
		: null;

	return (
		<ScrollView
			className="flex-1 bg-background"
			refreshControl={
				<RefreshControl
					onRefresh={() => thread.refetch()}
					refreshing={thread.isRefetching}
				/>
			}
		>
			{item ? (
				<Pressable
					accessibilityRole="link"
					className="mx-4 mt-4 rounded-lg border border-border p-3"
					disabled={!itemHref}
					onPress={() => itemHref && router.push(itemHref)}
				>
					<Text className="text-muted text-xs">
						Replying to{" "}
						{item.target.itemType === "news" ? "a story" : "an entry"}
					</Text>
					<Text
						className="font-medium text-foreground text-sm"
						numberOfLines={2}
					>
						{item.title}
					</Text>
				</Pressable>
			) : null}
			{ancestors.map((above) => (
				<View key={above.id}>
					<PostCard post={above} />
					<RowSeparator />
				</View>
			))}
			<PostCard post={post} pressable={false} />
			<Replies
				fetchPage={(page) => getPostReplies(id, page)}
				queryKey={["post", id]}
			/>
		</ScrollView>
	);
}
