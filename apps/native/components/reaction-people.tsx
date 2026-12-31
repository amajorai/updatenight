import { useQuery } from "@tanstack/react-query";
import type { ReactionPeople as Reacted } from "@updatenight/types/reactions";
import { openBrowserAsync } from "expo-web-browser";
import { Spinner } from "heroui-native";
import { Pressable, ScrollView, Text, View } from "react-native";

import { Avatar } from "@/components/ui";
import { getReactionPeople } from "@/lib/community-api";
import { errorWords } from "@/lib/error-words";
import { chipWords, othersWords } from "@/lib/post-reactions";
import { SITE_URL } from "@/lib/site";

function Group({ count, emoji, others, people }: Reacted) {
	const more = othersWords(others, people.length);
	return (
		<View className="pb-3">
			<Text
				accessibilityLabel={chipWords({ count, emoji })}
				accessibilityRole="header"
				className="px-4 py-1 font-medium text-base text-foreground"
			>
				{emoji} {count}
			</Text>
			{people.map(({ handle, image, name }) => (
				<Pressable
					accessibilityHint="Opens the profile on the website"
					accessibilityRole="link"
					className="min-h-11 flex-row items-center gap-3 px-4 py-1.5 active:bg-surface-secondary"
					key={handle}
					onPress={() =>
						openBrowserAsync(
							`${SITE_URL}/people/${encodeURIComponent(handle)}`,
						)
					}
				>
					<Avatar name={name} size={32} uri={image} />
					<View className="min-w-0 flex-1">
						<Text
							className="font-medium text-foreground text-sm"
							numberOfLines={1}
						>
							{name}
						</Text>
						<Text className="text-muted text-xs" numberOfLines={1}>
							@{handle}
						</Text>
					</View>
				</Pressable>
			))}
			{more ? (
				<Text className="px-4 py-1.5 text-muted text-sm">{more}</Text>
			) : null}
		</View>
	);
}

/** Who reacted to a post, by emoji; the held one comes first. */
export function ReactionPeople({
	first,
	postId,
}: {
	first?: string;
	postId: string;
}) {
	const query = useQuery({
		gcTime: 0,
		queryFn: () => getReactionPeople(postId),
		queryKey: ["reaction-people", postId],
	});
	if (query.isPending) {
		return (
			<View className="items-center py-6">
				<Spinner size="sm" />
			</View>
		);
	}
	if (query.isLoadingError) {
		return (
			<Pressable
				accessibilityRole="button"
				className="px-4 py-4"
				onPress={() => query.refetch()}
			>
				<Text className="text-muted text-sm">
					{errorWords(query.error)} Tap to try again.
				</Text>
			</Pressable>
		);
	}
	const held = query.data.filter(({ emoji }) => emoji === first);
	const rest = query.data.filter(({ emoji }) => emoji !== first);
	return (
		<ScrollView>
			{query.data.length === 0 ? (
				<Text className="px-4 py-4 text-muted text-sm">No reactions yet.</Text>
			) : null}
			{[...held, ...rest].map((reacted) => (
				<Group key={reacted.emoji} {...reacted} />
			))}
		</ScrollView>
	);
}
