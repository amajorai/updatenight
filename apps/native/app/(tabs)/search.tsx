import { useQuery } from "@tanstack/react-query";
import { type Href, router, useLocalSearchParams } from "expo-router";
import { SearchField } from "heroui-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { EntryRow } from "@/components/cards";
import {
	Avatar,
	EmptyState,
	ErrorState,
	LoadingState,
	RowSeparator,
} from "@/components/ui";
import { searchEntries } from "@/lib/api";
import { quickSearch } from "@/lib/community-api";
import { timeAgo } from "@/lib/format";

const SUGGESTIONS = [
	"browser automation",
	"vector database",
	"coding agent",
	"MCP for GitHub",
	"speech to text",
];

function SectionTitle({ children }: { children: string }) {
	return (
		<Text className="px-4 pt-5 pb-1 font-semibold text-muted text-xs uppercase tracking-wider">
			{children}
		</Text>
	);
}

export default function SearchScreen() {
	// The words live in the route, so the results are still there after Back.
	const params = useLocalSearchParams<{ q?: string }>();
	const q = (params.q ?? "").trim();
	const [text, setText] = useState(params.q ?? "");

	useEffect(() => {
		const timer = setTimeout(() => {
			if (text.trim() !== q) {
				router.setParams({ q: text.trim() || undefined });
			}
		}, 400);
		return () => clearTimeout(timer);
	}, [text, q]);

	const tools = useQuery({
		queryKey: ["search", q],
		queryFn: () => searchEntries({ q, limit: 20 }),
		enabled: q.length > 0,
	});
	const posts = useQuery({
		queryKey: ["quick-search", q],
		queryFn: () => quickSearch(q),
		enabled: q.length > 1,
	});

	const postRows = posts.data?.posts ?? [];
	const toolRows = tools.data?.items ?? [];

	return (
		<View className="flex-1 bg-background">
			<View className="border-border border-b px-4 py-3">
				<SearchField onChange={setText} value={text}>
					<SearchField.Group>
						<SearchField.SearchIcon />
						<SearchField.Input
							autoCapitalize="none"
							autoCorrect={false}
							autoFocus={!q}
							onSubmitEditing={() =>
								router.setParams({ q: text.trim() || undefined })
							}
							placeholder="Search tools, skills, MCP and posts"
							returnKeyType="search"
						/>
						<SearchField.ClearButton />
					</SearchField.Group>
				</SearchField>
			</View>

			{q.length === 0 ? (
				<ScrollView keyboardShouldPersistTaps="handled">
					<SectionTitle>Try</SectionTitle>
					<View className="flex-row flex-wrap gap-2 px-4 pt-1">
						{SUGGESTIONS.map((words) => (
							<Pressable
								accessibilityRole="button"
								className="rounded-full border border-border px-3 py-1.5"
								key={words}
								onPress={() => {
									setText(words);
									router.setParams({ q: words });
								}}
							>
								<Text className="text-foreground text-sm">{words}</Text>
							</Pressable>
						))}
					</View>
				</ScrollView>
			) : tools.isPending ? (
				<LoadingState />
			) : tools.isError ? (
				<ErrorState error={tools.error} onRetry={() => tools.refetch()} />
			) : toolRows.length === 0 && postRows.length === 0 ? (
				<EmptyState
					body="Try other words, or browse the directory."
					icon="search-outline"
					title={`Nothing found for "${q}"`}
				/>
			) : (
				<ScrollView
					keyboardDismissMode="on-drag"
					keyboardShouldPersistTaps="handled"
				>
					{toolRows.length > 0 ? (
						<>
							<SectionTitle>Directory</SectionTitle>
							{toolRows.map((result, index) => (
								<View key={result.entryId}>
									{index > 0 ? <RowSeparator /> : null}
									<EntryRow entry={result} />
								</View>
							))}
						</>
					) : null}
					{postRows.length > 0 ? (
						<>
							<SectionTitle>Posts</SectionTitle>
							{postRows.map((post, index) => (
								<View key={post.id}>
									{index > 0 ? <RowSeparator /> : null}
									<Pressable
										accessibilityHint="Opens the post"
										android_ripple={{ color: "rgba(127,127,127,0.12)" }}
										className="flex-row gap-3 px-4 py-3"
										onPress={() => router.push(`/post/${post.id}` as Href)}
									>
										<Avatar
											name={post.author.name}
											size={32}
											uri={post.author.image}
										/>
										<View className="min-w-0 flex-1">
											<Text className="text-muted text-xs" numberOfLines={1}>
												{post.author.name} · @{post.author.handle} ·{" "}
												{timeAgo(post.createdAt)}
											</Text>
											<Text
												className="text-foreground text-sm leading-5"
												numberOfLines={3}
											>
												{post.excerpt}
											</Text>
										</View>
									</Pressable>
								</View>
							))}
						</>
					) : null}
					<View className="h-8" />
				</ScrollView>
			)}
		</View>
	);
}
