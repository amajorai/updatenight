import { useQuery } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import {
	Button,
	Chip,
	Separator,
	Skeleton,
	SkeletonGroup,
	useThemeColor,
} from "heroui-native";
import { Linking, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { type EntryKind, getEntry } from "@/lib/api";

const KIND_LABELS: Record<EntryKind, string> = {
	tool: "Tool",
	skill: "Skill",
	mcp: "MCP Server",
};

const KIND_COLORS: Record<EntryKind, "primary" | "secondary" | "tertiary"> = {
	tool: "primary",
	skill: "secondary",
	mcp: "tertiary",
};

function DetailSkeleton() {
	return (
		<SkeletonGroup>
			<View className="gap-4 p-4">
				<Skeleton className="h-8 w-3/4 rounded-lg" />
				<Skeleton className="h-4 w-full rounded-lg" />
				<Skeleton className="h-4 w-2/3 rounded-lg" />
				<Skeleton className="h-32 w-full rounded-xl" />
			</View>
		</SkeletonGroup>
	);
}

export default function EntryDetailScreen() {
	const { kind, slug } = useLocalSearchParams<{
		kind: EntryKind;
		slug: string;
	}>();
	const insets = useSafeAreaInsets();
	const foregroundColor = useThemeColor("foreground");
	const backgroundColor = useThemeColor("background");

	const { data: entry, isLoading, isError } = useQuery({
		queryKey: ["entry", kind, slug],
		queryFn: () => getEntry(kind, slug),
		enabled: !!kind && !!slug,
	});

	return (
		<View
			className="flex-1 bg-background"
			style={{ paddingTop: insets.top }}
		>
			{/* Header */}
			<View
				className="flex-row items-center gap-2 px-4 py-3"
				style={{ backgroundColor }}
			>
				<TouchableOpacity
					className="mr-2 h-9 w-9 items-center justify-center rounded-full"
					onPress={() => router.back()}
				>
					<Ionicons color={foregroundColor} name="close" size={22} />
				</TouchableOpacity>
				<Text className="flex-1 font-semibold text-foreground text-lg" numberOfLines={1}>
					{entry?.name ?? (isLoading ? "" : kind ? KIND_LABELS[kind] : "Entry")}
				</Text>
			</View>

			<Separator />

			{isLoading ? (
				<DetailSkeleton />
			) : isError || !entry ? (
				<View className="flex-1 items-center justify-center p-4">
					<Text className="text-center text-danger">Failed to load entry</Text>
					<Button
						className="mt-4"
						onPress={() => router.back()}
						variant="secondary"
					>
						<Button.Label>Go Back</Button.Label>
					</Button>
				</View>
			) : (
				<ScrollView
					contentContainerStyle={{
						padding: 16,
						paddingBottom: insets.bottom + 24,
					}}
					showsVerticalScrollIndicator={false}
				>
					{/* Meta badges */}
					<View className="mb-4 flex-row flex-wrap gap-2">
						<Chip variant={KIND_COLORS[entry.kind]}>{KIND_LABELS[entry.kind]}</Chip>
						{entry.pricing && (
							<Chip variant="soft">
								{entry.pricing.charAt(0).toUpperCase() + entry.pricing.slice(1)}
							</Chip>
						)}
						{entry.featured && (
							<Chip variant="secondary">Featured</Chip>
						)}
					</View>

					{/* Title + tagline */}
					<Text className="mb-2 font-bold text-foreground text-2xl">
						{entry.name}
					</Text>
					<Text className="mb-4 text-muted text-base leading-relaxed">
						{entry.tagline}
					</Text>

					{/* Description */}
					{entry.description && (
						<>
							<Separator className="mb-4" />
							<View className="mb-4">
								<Text className="mb-2 font-semibold text-foreground">
									About
								</Text>
								<Text className="text-foreground text-sm leading-relaxed">
									{entry.description}
								</Text>
							</View>
						</>
					)}

					{/* Categories */}
					{entry.categories.length > 0 && (
						<View className="mb-4">
							<Text className="mb-2 font-semibold text-foreground">
								Categories
							</Text>
							<View className="flex-row flex-wrap gap-2">
								{entry.categories.map((cat) => (
									<Chip key={cat} variant="tertiary">
										{cat}
									</Chip>
								))}
							</View>
						</View>
					)}

					{/* Tags */}
					{entry.tags && entry.tags.length > 0 && (
						<View className="mb-4">
							<Text className="mb-2 font-semibold text-foreground">Tags</Text>
							<View className="flex-row flex-wrap gap-2">
								{entry.tags.map((tag) => (
									<Chip key={tag} size="sm" variant="soft">
										{tag}
									</Chip>
								))}
							</View>
						</View>
					)}

					<Separator className="mb-4" />

					{/* Action buttons */}
					<View className="gap-3">
						{entry.homepageUrl && (
							<Button
								onPress={() => {
									if (entry.homepageUrl) Linking.openURL(entry.homepageUrl);
								}}
								variant="primary"
							>
								<Button.Label>Visit Website</Button.Label>
							</Button>
						)}
						{entry.sourceUrl && (
							<Button
								onPress={() => {
									if (entry.sourceUrl) Linking.openURL(entry.sourceUrl);
								}}
								variant="secondary"
							>
								<Button.Label>View Source</Button.Label>
							</Button>
						)}
						<Button onPress={() => router.back()} variant="ghost">
							<Button.Label>Back</Button.Label>
						</Button>
					</View>
				</ScrollView>
			)}
		</View>
	);
}
