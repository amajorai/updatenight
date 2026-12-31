import { useInfiniteQuery } from "@tanstack/react-query";
import { type Href, router } from "expo-router";
import { Button, Spinner } from "heroui-native";
import { Pressable, Text, View } from "react-native";

import { PostCard } from "@/components/post-card";
import { RowSeparator } from "@/components/ui";
import { REPLIES_PAGE, type ThreadRepliesPage } from "@/lib/community-api";
import { countWords } from "@/lib/format";
import { uniqueBy } from "@/lib/unique-by";

/** The replies under a post, story or entry, oldest first, a page at a time. */
export function Replies({
	queryKey,
	fetchPage,
}: {
	queryKey: readonly unknown[];
	fetchPage: (page: number) => Promise<ThreadRepliesPage>;
}) {
	const replies = useInfiniteQuery({
		queryKey: ["replies", ...queryKey],
		queryFn: ({ pageParam }) => fetchPage(pageParam),
		initialPageParam: 1,
		getNextPageParam: (last) =>
			last.page * (last.limit || REPLIES_PAGE) < last.total
				? last.page + 1
				: undefined,
	});

	const total = replies.data?.pages[0]?.total ?? 0;
	const items = uniqueBy(
		replies.data?.pages.flatMap((page) => page.items) ?? [],
		(reply) => reply.post.id,
	);

	return (
		<View className="border-border border-t">
			<Text className="px-4 pt-4 pb-1 font-semibold text-foreground text-sm">
				{countWords(total, "reply", "replies", "Replies")}
			</Text>
			{replies.isPending ? (
				<View className="items-center py-6">
					<Spinner size="sm" />
				</View>
			) : replies.isLoadingError ? (
				<Pressable className="px-4 py-4" onPress={() => replies.refetch()}>
					<Text className="text-muted text-sm">
						Could not load the replies. Tap to try again.
					</Text>
				</Pressable>
			) : items.length === 0 ? (
				<Text className="px-4 pt-1 pb-6 text-muted text-sm">
					No replies yet.
				</Text>
			) : (
				<View>
					{items.map((reply, index) => (
						<View key={reply.post.id}>
							{index > 0 ? <RowSeparator /> : null}
							<PostCard post={reply.post} />
							{reply.preview.length > 0 ? (
								<View className="ml-8 border-border border-l">
									{reply.preview.map((answer) => (
										<PostCard key={answer.id} post={answer} />
									))}
								</View>
							) : null}
							{reply.moreReplies > 0 ? (
								<Pressable
									accessibilityRole="button"
									className="ml-12 pb-3"
									onPress={() => router.push(`/post/${reply.post.id}` as Href)}
								>
									<Text className="font-medium text-muted text-sm">
										{countWords(
											reply.moreReplies,
											"more reply",
											"more replies",
											"",
										)}
									</Text>
								</Pressable>
							) : null}
						</View>
					))}
					{replies.hasNextPage ? (
						<View className="gap-2 px-4 py-4">
							{replies.isFetchNextPageError && !replies.isFetchingNextPage ? (
								<Text className="text-muted text-sm">
									Could not load more replies. Please try again.
								</Text>
							) : null}
							<Button
								className="rounded-lg"
								isDisabled={replies.isFetchingNextPage}
								onPress={() => replies.fetchNextPage()}
								size="sm"
								variant="outline"
							>
								{replies.isFetchingNextPage ? (
									<Spinner size="sm" />
								) : (
									<Button.Label>Show more replies</Button.Label>
								)}
							</Button>
						</View>
					) : null}
				</View>
			)}
		</View>
	);
}
