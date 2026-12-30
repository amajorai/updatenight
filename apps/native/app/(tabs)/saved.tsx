import { useQuery } from "@tanstack/react-query";
import { type Href, router } from "expo-router";
import { FlatList, RefreshControl, View } from "react-native";

import { EntryRow } from "@/components/cards";
import {
	EmptyState,
	ErrorState,
	LoadingState,
	RowSeparator,
} from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { timeAgo } from "@/lib/format";
import { getSavedEntries } from "@/lib/library-api";

export default function SavedScreen() {
	const { data: session, isPending: sessionPending } = authClient.useSession();
	const signedIn = Boolean(session?.user);

	const saved = useQuery({
		queryKey: ["library", session?.user?.id],
		queryFn: getSavedEntries,
		enabled: signedIn,
	});

	if (sessionPending) {
		return <LoadingState />;
	}
	if (!signedIn) {
		return (
			<View className="flex-1 bg-background">
				<EmptyState
					actionLabel="Sign in"
					body="Sign in to keep tools, skills and MCP servers in one place."
					icon="bookmark-outline"
					onAction={() => router.push("/sign-in" as Href)}
					title="Your saved tools"
				/>
			</View>
		);
	}
	if (saved.isPending) {
		return <LoadingState />;
	}
	if (saved.isLoadingError) {
		return <ErrorState error={saved.error} onRetry={() => saved.refetch()} />;
	}

	return (
		<View className="flex-1 bg-background">
			<FlatList
				ItemSeparatorComponent={RowSeparator}
				ListEmptyComponent={
					<EmptyState
						actionLabel="Browse the directory"
						body="Tap Save on a tool, skill or MCP server to keep it here."
						icon="bookmark-outline"
						onAction={() => router.navigate("/directory" as Href)}
						title="Nothing saved yet"
					/>
				}
				contentContainerStyle={{ flexGrow: 1 }}
				data={saved.data}
				keyExtractor={(row) => row.saveId}
				refreshControl={
					<RefreshControl
						onRefresh={() => saved.refetch()}
						refreshing={saved.isRefetching}
					/>
				}
				renderItem={({ item }) => (
					<EntryRow
						entry={item.entry}
						trailing={`Saved ${timeAgo(item.savedAt)}`}
					/>
				)}
			/>
		</View>
	);
}
