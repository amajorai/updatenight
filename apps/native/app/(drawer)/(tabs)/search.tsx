import { useQuery } from "@tanstack/react-query";
import {
	Button,
	Chip,
	Input,
	Separator,
	Spinner,
	Surface,
	TextField,
} from "heroui-native";
import { useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, ScrollView, Text, View } from "react-native";

import { EntryCard } from "@/components/entry-card";
import { Container } from "@/components/container";
import { type EntryKind, searchEntries } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { SITE_URL } from "@/lib/site";

const KIND_FILTERS: { value: EntryKind | "all"; label: string }[] = [
	{ value: "all", label: "All" },
	{ value: "tool", label: "Tools" },
	{ value: "skill", label: "Skills" },
	{ value: "mcp", label: "MCP" },
];

export default function SearchScreen() {
	const { data: session } = authClient.useSession();
	const [query, setQuery] = useState("");
	const [submittedQuery, setSubmittedQuery] = useState("");
	const [kindFilter, setKindFilter] = useState<EntryKind | "all">("all");

	const {
		data,
		isLoading,
		isError,
		error,
	} = useQuery({
		queryKey: ["search", submittedQuery, kindFilter],
		queryFn: () =>
			searchEntries({
				q: submittedQuery,
				kind: kindFilter === "all" ? undefined : kindFilter,
				limit: 24,
			}),
		enabled: submittedQuery.length > 0,
	});

	const handleSearch = () => {
		const trimmed = query.trim();
		if (trimmed.length < 2) return;
		setSubmittedQuery(trimmed);
	};

	return (
		<Container isScrollable={false}>
			<KeyboardAvoidingView
				behavior={Platform.OS === "ios" ? "padding" : "height"}
				className="flex-1"
			>
				<View className="px-4 pt-4">
					<View className="mb-3 flex-row gap-2">
						<View className="flex-1">
							<TextField>
								<Input
									autoCapitalize="none"
									onChangeText={setQuery}
									onSubmitEditing={handleSearch}
									placeholder="Search AI tools, skills, MCP..."
									returnKeyType="search"
									value={query}
								/>
							</TextField>
						</View>
						<Button
							isDisabled={query.trim().length < 2 || isLoading}
							onPress={handleSearch}
							variant="primary"
						>
							{isLoading ? (
								<Spinner color="default" size="sm" />
							) : (
								<Button.Label>Search</Button.Label>
							)}
						</Button>
					</View>

					{/* Kind filter chips */}
					<ScrollView
						className="mb-3"
						horizontal
						showsHorizontalScrollIndicator={false}
					>
						<View className="flex-row gap-2">
							{KIND_FILTERS.map(({ value, label }) => (
								<Chip
									key={value}
									onPress={() => setKindFilter(value)}
									variant={kindFilter === value ? "primary" : "tertiary"}
								>
									{label}
								</Chip>
							))}
						</View>
					</ScrollView>

					<Separator className="mb-3" />
				</View>

				<ScrollView
					contentContainerStyle={{ flexGrow: 1, padding: 16 }}
					keyboardShouldPersistTaps="handled"
					showsVerticalScrollIndicator={false}
				>
					{!session?.user && !submittedQuery && (
						<Surface className="rounded-xl p-4" variant="secondary">
							<Text className="mb-1 font-medium text-foreground">
								AI-Powered Search
							</Text>
							<Text className="text-muted text-sm">
								Sign in to use semantic search and find exactly what you need.
							</Text>
						</Surface>
					)}

					{!submittedQuery && session?.user && (
						<View className="flex-1 items-center justify-center py-12">
							<Text className="text-center text-muted">
								Type a query above to search with AI
							</Text>
						</View>
					)}

					{isError && (
						<Surface className="rounded-xl p-4" variant="secondary">
							<Text className="text-center text-danger">
								{error?.message ?? "Search failed. Please try again."}
							</Text>
						</Surface>
					)}

					{data?.blurred && (
						<Surface className="mb-4 rounded-xl p-4" variant="secondary">
							<Text className="mb-1 font-medium text-foreground">
								Search Quota Reached
							</Text>
							<Text className="mb-3 text-muted text-sm">
								You've used your weekly search quota. Upgrade for more searches.
							</Text>
							<Button
								onPress={() => {
									Linking.openURL(`${SITE_URL}/pricing`);
								}}
								size="sm"
								variant="primary"
							>
								<Button.Label>Upgrade Plan</Button.Label>
							</Button>
						</Surface>
					)}

					{data && !data.blurred && data.items.length > 0 && (
						<View className="gap-3">
							<Text className="text-muted text-sm">
								{data.total} result{data.total !== 1 ? "s" : ""} for "
								{data.query}"
							</Text>
							{data.items.map((result) => (
								<EntryCard
									entry={{
										_id: result.entryId,
										kind: result.kind,
										slug: result.slug,
										name: result.name,
										tagline: result.tagline,
										categories: result.categories,
										pricing: result.pricing,
										ogImage: result.ogImage,
										featured: false,
										status: "published",
									}}
									key={result.entryId}
								/>
							))}
						</View>
					)}

					{data && !data.blurred && data.items.length === 0 && submittedQuery && (
						<View className="flex-1 items-center justify-center py-12">
							<Text className="text-center text-muted">
								No results found for "{submittedQuery}"
							</Text>
							<Text className="mt-1 text-center text-muted text-sm">
								Try different keywords or browse the Explore tab
							</Text>
						</View>
					)}
				</ScrollView>
			</KeyboardAvoidingView>
		</Container>
	);
}
