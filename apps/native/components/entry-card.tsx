import { router, type Href } from "expo-router";
import { Card, Chip } from "heroui-native";
import { Text, TouchableOpacity, View } from "react-native";

import type { Entry, EntryKind } from "@/lib/api";

const KIND_VARIANT: Record<EntryKind, "primary" | "secondary" | "tertiary"> = {
	tool: "primary",
	skill: "secondary",
	mcp: "tertiary",
};

interface Props {
	entry: Pick<
		Entry,
		| "_id"
		| "kind"
		| "slug"
		| "name"
		| "tagline"
		| "categories"
		| "pricing"
		| "ogImage"
		| "featured"
		| "status"
	>;
}

export function EntryCard({ entry }: Props) {
	return (
		<TouchableOpacity
			activeOpacity={0.7}
			onPress={() =>
				router.push(`/entry/${entry.kind}/${entry.slug}` as Href)
			}
		>
			<Card variant="secondary">
				<Card.Body className="p-4">
					<View className="mb-2 flex-row items-center gap-2">
						<Chip size="sm" variant={KIND_VARIANT[entry.kind]}>
							{entry.kind}
						</Chip>
						{entry.pricing === "free" && (
							<Chip size="sm" variant="soft">
								Free
							</Chip>
						)}
						{entry.pricing === "freemium" && (
							<Chip size="sm" variant="soft">
								Freemium
							</Chip>
						)}
						{entry.featured && (
							<Chip size="sm" variant="secondary">
								Featured
							</Chip>
						)}
					</View>
					<Card.Title className="mb-1 text-base" numberOfLines={1}>
						{entry.name}
					</Card.Title>
					<Card.Description numberOfLines={2}>
						{entry.tagline}
					</Card.Description>
					{entry.categories.length > 0 && (
						<View className="mt-2 flex-row flex-wrap gap-1">
							{entry.categories.slice(0, 3).map((cat) => (
								<Text className="text-muted text-xs" key={cat}>
									#{cat}
								</Text>
							))}
						</View>
					)}
				</Card.Body>
			</Card>
		</TouchableOpacity>
	);
}
