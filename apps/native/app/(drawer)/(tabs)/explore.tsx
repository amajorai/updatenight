import { useQuery } from "@tanstack/react-query";
import {
	SearchField,
	Skeleton,
	SkeletonGroup,
	Tabs,
} from "heroui-native";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import { EntryCard } from "@/components/entry-card";
import { Container } from "@/components/container";
import { type EntryKind, getEntries } from "@/lib/api";

const KINDS: { key: EntryKind; label: string }[] = [
	{ key: "tool", label: "Tools" },
	{ key: "skill", label: "Skills" },
	{ key: "mcp", label: "MCP" },
];

function EntryList({ kind }: { kind: EntryKind }) {
	const [search, setSearch] = useState("");

	const { data, isLoading, isError } = useQuery({
		queryKey: ["entries", kind, search],
		queryFn: () =>
			getEntries({ kind, q: search || undefined, limit: 48 }),
		placeholderData: (prev) => prev,
	});

	return (
		<View className="flex-1">
			<View className="mb-4 px-4 pt-4">
				<SearchField onChange={setSearch} value={search}>
					<SearchField.Group>
						<SearchField.SearchIcon />
						<SearchField.Input placeholder={`Search ${kind}s...`} />
						<SearchField.ClearButton />
					</SearchField.Group>
				</SearchField>
			</View>

			{isLoading && !data ? (
				<SkeletonGroup>
					<View className="gap-3 px-4">
						{[1, 2, 3, 4, 5].map((i) => (
							<Skeleton className="h-24 w-full rounded-xl" key={i} />
						))}
					</View>
				</SkeletonGroup>
			) : isError ? (
				<View className="flex-1 items-center justify-center p-4">
					<Text className="text-center text-danger">
						Failed to load. Pull down to retry.
					</Text>
				</View>
			) : data?.items.length === 0 ? (
				<View className="flex-1 items-center justify-center p-4">
					<Text className="text-center text-muted">
						{search ? `No results for "${search}"` : `No ${kind}s yet`}
					</Text>
				</View>
			) : (
				<ScrollView
					contentContainerStyle={{ padding: 16, gap: 12 }}
					showsVerticalScrollIndicator={false}
				>
					{data?.items.map((entry) => (
						<EntryCard entry={entry} key={entry._id} />
					))}
				</ScrollView>
			)}
		</View>
	);
}

export default function ExploreScreen() {
	const [activeKind, setActiveKind] = useState<EntryKind>("tool");

	return (
		<View className="flex-1 bg-background">
			<View className="px-4 pt-4">
				<Tabs
					onValueChange={(v) => setActiveKind(v as EntryKind)}
					value={activeKind}
				>
					<Tabs.List>
						{KINDS.map(({ key, label }) => (
							<Tabs.Trigger key={key} value={key}>
								<Tabs.Label>{label}</Tabs.Label>
							</Tabs.Trigger>
						))}
					</Tabs.List>
				</Tabs>
			</View>
			<EntryList kind={activeKind} />
		</View>
	);
}
