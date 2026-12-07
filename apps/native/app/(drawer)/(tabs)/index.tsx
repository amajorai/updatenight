import { useQuery } from "@tanstack/react-query";
import { router, type Href } from "expo-router";
import {
	Card,
	Chip,
	Separator,
	Skeleton,
	SkeletonGroup,
} from "heroui-native";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";

import { EntryCard } from "@/components/entry-card";
import { NewsCard } from "@/components/news-card";
import { Container } from "@/components/container";
import { getEntries, getNews } from "@/lib/api";

function SectionHeader({ title }: { title: string }) {
	return (
		<Text className="mb-3 font-semibold text-foreground text-lg">{title}</Text>
	);
}

function FeedSkeleton() {
	return (
		<SkeletonGroup>
			<View className="gap-3">
				{[1, 2, 3].map((i) => (
					<Skeleton className="h-24 w-full rounded-xl" key={i} />
				))}
			</View>
		</SkeletonGroup>
	);
}

export default function FeedScreen() {
	const { data: news, isLoading: newsLoading } = useQuery({
		queryKey: ["news", 7],
		queryFn: () => getNews({ days: 7, limit: 10 }),
	});

	const { data: featured, isLoading: featuredLoading } = useQuery({
		queryKey: ["entries", "featured"],
		queryFn: () => getEntries({ limit: 12 }),
	});

	const { data: newThisWeek } = useQuery({
		queryKey: ["entries", "new-this-week"],
		queryFn: () => getEntries({ limit: 16 }),
	});

	return (
		<Container>
			<View className="px-4 py-4">
				{/* Featured entries horizontal scroll */}
				<View className="mb-6">
					<SectionHeader title="Trending" />
					{featuredLoading ? (
						<SkeletonGroup>
							<ScrollView horizontal showsHorizontalScrollIndicator={false}>
								<View className="flex-row gap-3">
									{[1, 2, 3].map((i) => (
										<Skeleton className="h-32 w-48 rounded-xl" key={i} />
									))}
								</View>
							</ScrollView>
						</SkeletonGroup>
					) : (
						<ScrollView horizontal showsHorizontalScrollIndicator={false}>
							<View className="flex-row gap-3">
								{featured?.items.slice(0, 8).map((entry) => (
									<TouchableOpacity
										key={entry._id}
										onPress={() =>
											router.push(
												`/entry/${entry.kind}/${entry.slug}` as Href,
											)
										}
									>
										<Card className="w-48 overflow-hidden" variant="secondary">
											<Card.Body className="p-3">
												<View className="mb-2 flex-row items-center justify-between">
													<Chip
														size="sm"
														variant={
															entry.kind === "tool"
																? "primary"
																: entry.kind === "skill"
																	? "secondary"
																	: "tertiary"
														}
													>
														{entry.kind}
													</Chip>
													{entry.pricing === "free" && (
														<Chip size="sm" variant="soft">
															Free
														</Chip>
													)}
												</View>
												<Card.Title className="text-base" numberOfLines={1}>
													{entry.name}
												</Card.Title>
												<Card.Description numberOfLines={2}>
													{entry.tagline}
												</Card.Description>
											</Card.Body>
										</Card>
									</TouchableOpacity>
								))}
							</View>
						</ScrollView>
					)}
				</View>

				<Separator className="mb-6" />

				{/* News feed */}
				<View className="mb-6">
					<SectionHeader title="Latest News" />
					{newsLoading ? (
						<FeedSkeleton />
					) : news?.items.length === 0 ? (
						<Card variant="secondary">
							<Card.Body className="items-center py-8">
								<Card.Description>
									No news yet. News shared by the community shows up here.
								</Card.Description>
							</Card.Body>
						</Card>
					) : (
						<View className="gap-3">
							{news?.items.map((item) => (
								<NewsCard item={item} key={item._id} />
							))}
						</View>
					)}
				</View>

				<Separator className="mb-6" />

				{/* New entries */}
				<View className="mb-4">
					<SectionHeader title="Recently Added" />
					{newThisWeek ? (
						<View className="gap-3">
							{newThisWeek.items.slice(0, 8).map((entry) => (
								<EntryCard entry={entry} key={entry._id} />
							))}
						</View>
					) : (
						<FeedSkeleton />
					)}
				</View>
			</View>
		</Container>
	);
}
