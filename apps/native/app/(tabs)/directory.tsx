import { useInfiniteQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { SearchField } from "heroui-native";
import { useMemo } from "react";
import { FlatList, RefreshControl, Text, View } from "react-native";

import { EntryRow } from "@/components/cards";
import {
	EmptyState,
	ErrorState,
	ListFooter,
	LoadingState,
	RowSeparator,
	Segmented,
} from "@/components/ui";
import { type Entry, type EntryKind, getEntries } from "@/lib/api";
import { compactNumber } from "@/lib/format";
import { MAX_SEARCH_WORDS } from "@/lib/search-words";
import { useSearchText } from "@/lib/use-search-text";

const KINDS = [
	{ value: "tool", label: "Tools" },
	{ value: "skill", label: "Skills" },
	{ value: "mcp", label: "MCP" },
] as const;

const PAGE_SIZE = 24;

function kindFrom(value: string | undefined): EntryKind {
	return value === "skill" || value === "mcp" ? value : "tool";
}

export default function DirectoryScreen() {
	// Kind and filter live in the route, so Back returns to the same list.
	const params = useLocalSearchParams<{ kind?: string; q?: string }>();
	const kind = kindFrom(params.kind);
	const { q, setText, text } = useSearchText(params.q, 350);

	const list = useInfiniteQuery({
		queryKey: ["entries", kind, q],
		queryFn: ({ pageParam }) =>
			getEntries({
				kind,
				q: q || undefined,
				page: pageParam,
				limit: PAGE_SIZE,
			}),
		initialPageParam: 1,
		getNextPageParam: (last) =>
			last.page < last.pages ? last.page + 1 : undefined,
	});

	const entries = useMemo(() => {
		const seen = new Set<string>();
		const all: Entry[] = [];
		for (const page of list.data?.pages ?? []) {
			for (const entry of page.items) {
				if (!seen.has(entry._id)) {
					seen.add(entry._id);
					all.push(entry);
				}
			}
		}
		return all;
	}, [list.data]);
	const total = list.data?.pages[0]?.total ?? 0;
	const kindName =
		KINDS.find((option) => option.value === kind)?.label ?? "Tools";

	return (
		<View className="flex-1 bg-background">
			<View className="gap-3 border-border border-b px-4 py-3">
				<Segmented
					label="What to list"
					onChange={(value) => router.setParams({ kind: value })}
					options={KINDS}
					value={kind}
				/>
				<SearchField onChange={setText} value={text}>
					<SearchField.Group>
						<SearchField.SearchIcon />
						<SearchField.Input
							autoCapitalize="none"
							autoCorrect={false}
							maxLength={MAX_SEARCH_WORDS}
							placeholder={`Filter ${kindName.toLowerCase()}`}
							returnKeyType="search"
						/>
						<SearchField.ClearButton />
					</SearchField.Group>
				</SearchField>
				{list.data ? (
					<Text className="text-muted text-xs">
						{compactNumber(total)} {kindName.toLowerCase()}
						{q ? ` for "${q}"` : ""}
					</Text>
				) : null}
			</View>
			{list.isPending ? (
				<LoadingState />
			) : list.isLoadingError ? (
				<ErrorState error={list.error} onRetry={() => list.refetch()} />
			) : (
				<FlatList
					ItemSeparatorComponent={RowSeparator}
					ListEmptyComponent={
						<EmptyState
							body={q ? "Try other words." : undefined}
							icon="search-outline"
							title={
								q
									? `No ${kindName.toLowerCase()} match "${q}"`
									: "Nothing listed yet"
							}
						/>
					}
					ListFooterComponent={
						<ListFooter
							failed={list.isFetchNextPageError}
							loading={list.isFetchingNextPage}
							onRetry={() => list.fetchNextPage()}
						/>
					}
					data={entries}
					// Another list starts at its top, not where the last one was.
					key={`${kind}:${q}`}
					keyExtractor={(entry) => entry._id}
					keyboardDismissMode="on-drag"
					keyboardShouldPersistTaps="handled"
					onEndReached={() => {
						// After a failed page the person asks again, not the list itself.
						if (
							list.hasNextPage &&
							!(list.isFetchingNextPage || list.isFetchNextPageError)
						) {
							list.fetchNextPage();
						}
					}}
					onEndReachedThreshold={0.6}
					refreshControl={
						<RefreshControl
							onRefresh={() => list.refetch()}
							refreshing={list.isRefetching && !list.isFetchingNextPage}
						/>
					}
					renderItem={({ item }) => <EntryRow entry={item} />}
				/>
			)}
		</View>
	);
}
