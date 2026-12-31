import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useThemeColor } from "heroui-native";
import type { ComponentProps } from "react";
import {
	Pressable,
	RefreshControl,
	ScrollView,
	Text,
	View,
} from "react-native";

import { entryWebPath } from "@/components/cards";
import { LikeButton, ReplyCount } from "@/components/like-button";
import { Replies } from "@/components/replies";
import { SaveButton } from "@/components/save-button";
import { ShareButton } from "@/components/share-button";
import { Avatar, Badge, ErrorState, LoadingState } from "@/components/ui";
import { entryKindFrom, getEntry } from "@/lib/api";
import {
	getItemReplies,
	getReactions,
	reactionKey,
	setItemLike,
} from "@/lib/community-api";
import { compactNumber, hostOf, kindLabel, pricingLabel } from "@/lib/format";

function LinkRow({
	icon,
	label,
	url,
}: {
	icon: ComponentProps<typeof Ionicons>["name"];
	label: string;
	url: string;
}) {
	const muted = useThemeColor("muted");
	return (
		<Pressable
			accessibilityRole="link"
			android_ripple={{ color: "rgba(127,127,127,0.12)" }}
			className="flex-row items-center gap-3 py-3"
			onPress={() => WebBrowser.openBrowserAsync(url)}
		>
			<Ionicons color={muted} name={icon} size={18} />
			<View className="min-w-0 flex-1">
				<Text className="text-foreground text-sm">{label}</Text>
				<Text className="text-muted text-xs" numberOfLines={1}>
					{hostOf(url)}
				</Text>
			</View>
			<Ionicons color={muted} name="open-outline" size={16} />
		</Pressable>
	);
}

export default function EntryScreen() {
	const params = useLocalSearchParams<{ kind: string; slug: string }>();
	const kind = entryKindFrom(params.kind);
	const slug = params.slug ?? "";
	const muted = useThemeColor("muted");
	const queryClient = useQueryClient();

	const entry = useQuery({
		queryKey: ["entry", kind, slug],
		queryFn: () => getEntry(kind, slug),
		enabled: Boolean(slug),
	});
	const entryId = entry.data?._id;
	const key = entryId ? reactionKey("entry", entryId) : "";
	const reaction = useQuery({
		queryKey: ["reactions", key],
		queryFn: () => getReactions([key]).then((all) => all[key] ?? null),
		enabled: Boolean(entryId),
	});

	if (entry.isPending) {
		return <LoadingState />;
	}
	if (entry.isLoadingError) {
		return <ErrorState error={entry.error} onRetry={() => entry.refetch()} />;
	}

	const item = entry.data;
	const stars = item.github?.stars;
	const pricing = pricingLabel(item.pricing);
	const counts = reaction.data;
	const links = [
		item.homepageUrl
			? {
					icon: "globe-outline" as const,
					label: "Website",
					url: item.homepageUrl,
				}
			: null,
		item.repoUrl
			? {
					icon: "logo-github" as const,
					label: "Source code",
					url: item.repoUrl,
				}
			: null,
		item.docsUrl
			? { icon: "book-outline" as const, label: "Docs", url: item.docsUrl }
			: null,
	].filter((link) => link !== null);

	return (
		<>
			<Stack.Screen options={{ title: item.name }} />
			<ScrollView
				className="flex-1 bg-background"
				refreshControl={
					<RefreshControl
						onRefresh={() => {
							entry.refetch();
							reaction.refetch();
							queryClient.invalidateQueries({
								queryKey: ["replies", "entry", item._id],
							});
						}}
						refreshing={entry.isRefetching}
					/>
				}
			>
				<View className="gap-4 px-4 pt-4 pb-4">
					<View className="flex-row items-center gap-3">
						<Avatar
							name={item.brand?.name ?? item.name}
							square
							size={56}
							uri={item.brand?.logo}
						/>
						<View className="min-w-0 flex-1 gap-0.5">
							<Text
								className="font-bold text-foreground text-xl"
								numberOfLines={2}
							>
								{item.name}
							</Text>
							{item.brand?.name ? (
								<Text className="text-muted text-sm" numberOfLines={1}>
									by {item.brand.name}
								</Text>
							) : null}
						</View>
					</View>
					<View className="flex-row flex-wrap items-center gap-2">
						<Badge>{kindLabel(item.kind)}</Badge>
						{pricing ? <Badge>{pricing}</Badge> : null}
						{typeof stars === "number" && stars > 0 ? (
							<View className="flex-row items-center gap-1">
								<Ionicons color={muted} name="star-outline" size={13} />
								<Text className="text-muted text-xs">
									{compactNumber(stars)} stars
								</Text>
							</View>
						) : null}
					</View>
					<Text className="text-[15px] text-foreground leading-6" selectable>
						{item.tagline}
					</Text>
					<View className="flex-row gap-2">
						<SaveButton entryId={item._id} />
					</View>
					<View className="flex-row items-center gap-4">
						<LikeButton
							count={counts?.likeCount ?? 0}
							label={`Like ${item.name}`}
							liked={counts?.liked ?? false}
							onToggle={(liked) => setItemLike("entry", item._id, liked)}
						/>
						<ReplyCount count={counts?.replyCount ?? 0} />
						<ShareButton path={entryWebPath(item)} title={item.name} />
					</View>
					{item.description && item.description !== item.tagline ? (
						<View className="gap-1">
							<Text className="font-semibold text-foreground text-sm">
								About
							</Text>
							<Text className="text-foreground text-sm leading-5" selectable>
								{item.description}
							</Text>
						</View>
					) : null}
					{links.length > 0 ? (
						<View className="border-border border-t">
							{links.map((link) => (
								<LinkRow
									icon={link.icon}
									key={link.label}
									label={link.label}
									url={link.url}
								/>
							))}
						</View>
					) : null}
					{item.categories.length > 0 ? (
						<View className="flex-row flex-wrap gap-1.5">
							{item.categories.map((category) => (
								<Text className="text-muted text-xs" key={category}>
									#{category}
								</Text>
							))}
						</View>
					) : null}
				</View>
				<Replies
					fetchPage={(page) =>
						getItemReplies("entry", item._id, page).then(
							(result) => result.replies,
						)
					}
					queryKey={["entry", item._id]}
				/>
			</ScrollView>
		</>
	);
}
