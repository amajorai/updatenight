import { Ionicons } from "@expo/vector-icons";
import { Card, Chip, useThemeColor } from "heroui-native";
import { Linking, Text, TouchableOpacity, View } from "react-native";

import type { NewsItem } from "@/lib/api";

const SENTIMENT_VARIANT: Record<
	NewsItem["sentiment"],
	"primary" | "secondary" | "tertiary" | "soft"
> = {
	positive: "primary",
	neutral: "tertiary",
	negative: "soft",
	controversial: "secondary",
};

function formatDate(iso: string): string {
	const date = new Date(iso);
	const now = new Date();
	const diffMs = now.getTime() - date.getTime();
	const diffHrs = Math.floor(diffMs / (1000 * 60 * 60));
	const diffDays = Math.floor(diffHrs / 24);

	if (diffHrs < 1) return "Just now";
	if (diffHrs < 24) return `${diffHrs}h ago`;
	if (diffDays < 7) return `${diffDays}d ago`;
	return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

interface Props {
	item: NewsItem;
}

export function NewsCard({ item }: Props) {
	const mutedColor = useThemeColor("muted");

	const handlePress = () => {
		if (item.sourceUrl) {
			Linking.openURL(item.sourceUrl);
		}
	};

	return (
		<TouchableOpacity activeOpacity={0.7} onPress={handlePress}>
			<Card variant="secondary">
				<Card.Body className="p-4">
					<View className="mb-2 flex-row items-center gap-2">
						<Chip
							color={item.sentiment === "negative" ? "danger" : undefined}
							size="sm"
							variant={SENTIMENT_VARIANT[item.sentiment]}
						>
							{item.category}
						</Chip>
						{item.sourceName && (
							<Text className="text-muted text-xs">{item.sourceName}</Text>
						)}
						<Text className="ml-auto text-muted text-xs">
							{formatDate(item.postedAt)}
						</Text>
					</View>

					<Card.Title className="mb-1 text-base leading-snug" numberOfLines={2}>
						{item.title}
					</Card.Title>

					<Card.Description numberOfLines={3}>
						{item.summary}
					</Card.Description>

					{item.whyItMatters && (
						<View className="mt-2 rounded-lg bg-accent/10 px-3 py-2">
							<Text className="font-medium text-accent text-xs">
								Why it matters
							</Text>
							<Text
								className="mt-0.5 text-foreground text-xs leading-relaxed"
								numberOfLines={2}
							>
								{item.whyItMatters}
							</Text>
						</View>
					)}

					{item.sourceUrl && (
						<View className="mt-3 flex-row items-center gap-1">
							<Ionicons color={mutedColor} name="open-outline" size={12} />
							<Text className="text-muted text-xs">Read more</Text>
						</View>
					)}
				</Card.Body>
			</Card>
		</TouchableOpacity>
	);
}
