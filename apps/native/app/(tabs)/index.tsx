import { useInfiniteQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { FlatList, RefreshControl, View } from "react-native";

import { StoryCard } from "@/components/cards";
import { PostCard } from "@/components/post-card";
import {
	EmptyState,
	ErrorState,
	ListFooter,
	LoadingState,
	RowSeparator,
	Segmented,
} from "@/components/ui";
import {
	type FeedRow,
	type FeedSort,
	feedRowKey,
	getFeedPage,
	type ItemReaction,
	reactionKey,
} from "@/lib/community-api";

const SORTS = [
	{ value: "recent", label: "Recent" },
	{ value: "trending", label: "Trending" },
] as const;

export default function HomeScreen() {
	// The tab lives in the route, so it is still there after Back.
	const params = useLocalSearchParams<{ sort?: string }>();
	const sort: FeedSort = params.sort === "trending" ? "trending" : "recent";

	const feed = useInfiniteQuery({
		queryKey: ["feed", sort],
		queryFn: ({ pageParam }) => getFeedPage(sort, pageParam),
		initialPageParam: 1,
		getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
	});

	const { rows, reactions } = useMemo(() => {
		const seen = new Set<string>();
		const all: FeedRow[] = [];
		const byKey: Record<string, ItemReaction> = {};
		for (const page of feed.data?.pages ?? []) {
			Object.assign(byKey, page.reactions);
			for (const row of page.rows) {
				const key = feedRowKey(row);
				if (!seen.has(key)) {
					seen.add(key);
					all.push(row);
				}
			}
		}
		return { rows: all, reactions: byKey };
	}, [feed.data]);

	const header = (
		<View className="border-border border-b bg-background px-4 py-3">
			<Segmented
				label="Feed order"
				onChange={(value) => router.setParams({ sort: value })}
				options={SORTS}
				value={sort}
			/>
		</View>
	);

	if (feed.isPending) {
		return (
			<View className="flex-1 bg-background">
				{header}
				<LoadingState />
			</View>
		);
	}
	if (feed.isLoadingError) {
		return (
			<View className="flex-1 bg-background">
				{header}
				<ErrorState error={feed.error} onRetry={() => feed.refetch()} />
			</View>
		);
	}

	return (
		<View className="flex-1 bg-background">
			{header}
			<FlatList
				ItemSeparatorComponent={RowSeparator}
				ListEmptyComponent={
					<EmptyState
						body="New posts and stories show up here."
						icon="newspaper-outline"
						title="Nothing here yet"
					/>
				}
				ListFooterComponent={
					<ListFooter
						failed={feed.isFetchNextPageError}
						loading={feed.isFetchingNextPage}
						onRetry={() => feed.fetchNextPage()}
					/>
				}
				data={rows}
				keyExtractor={feedRowKey}
				onEndReached={() => {
					// After a failed page the person asks again, not the list itself.
					if (
						feed.hasNextPage &&
						!(feed.isFetchingNextPage || feed.isFetchNextPageError)
					) {
						feed.fetchNextPage();
					}
				}}
				onEndReachedThreshold={0.6}
				refreshControl={
					<RefreshControl
						onRefresh={() => feed.refetch()}
						refreshing={feed.isRefetching && !feed.isFetchingNextPage}
					/>
				}
				renderItem={({ item }) =>
					item.kind === "post" ? (
						<PostCard post={item.post} />
					) : (
						<StoryCard
							reaction={reactions[reactionKey("news", item.story._id)]}
							story={item.story}
						/>
					)
				}
			/>
		</View>
	);
}
