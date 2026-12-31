import { Ionicons } from "@expo/vector-icons";
import { cn, useThemeColor } from "heroui-native";
import type { Ref } from "react";
import { Pressable, Text, View } from "react-native";

import { HoldButton } from "@/components/hold-button";
import { compactNumber } from "@/lib/format";
import { type Like, type LikeFields, useLike } from "@/lib/use-like";

/** The heart with its count. On a post, holding it opens the reactions. */
export function Heart({
	label,
	like,
	onHold,
	ref,
}: {
	/** What is liked, for screen readers: "Like this story". */
	label: string;
	like: Like;
	onHold?: () => void;
	ref?: Ref<View>;
}) {
	const muted = useThemeColor("muted");
	const danger = useThemeColor("danger");
	const { count, liked } = like;
	return (
		<HoldButton
			accessibilityLabel={liked ? `Unlike: ${label}` : label}
			accessibilityState={{ selected: liked }}
			className="flex-row items-center gap-1.5 py-1 pr-2"
			hitSlop={8}
			holdLabel="Add reaction"
			onHold={onHold}
			onPress={() => like.set(!liked)}
			ref={ref}
		>
			<Ionicons
				color={liked ? danger : muted}
				name={liked ? "heart" : "heart-outline"}
				size={18}
			/>
			<Text className={cn("text-sm", liked ? "text-danger" : "text-muted")}>
				{count > 0 ? compactNumber(count) : "Like"}
			</Text>
		</HoldButton>
	);
}

/** The heart under a news story or an entry. Signed out, it opens sign in. */
export function LikeButton({
	label,
	...fields
}: LikeFields & { label: string }) {
	const like = useLike(fields);
	return <Heart label={label} like={like} />;
}

/** The reply count under a post or story; opens its page when given one. */
export function ReplyCount({
	count,
	onPress,
}: {
	count: number;
	onPress?: () => void;
}) {
	const muted = useThemeColor("muted");
	const words = count === 1 ? "1 reply" : `${count} replies`;
	const content = (
		<>
			<Ionicons color={muted} name="chatbubble-outline" size={17} />
			<Text className="text-muted text-sm">{compactNumber(count)}</Text>
		</>
	);
	if (!onPress) {
		return (
			<View
				accessibilityLabel={words}
				className="flex-row items-center gap-1.5 py-1 pr-2"
			>
				{content}
			</View>
		);
	}
	return (
		<Pressable
			accessibilityLabel={words}
			accessibilityRole="button"
			className="flex-row items-center gap-1.5 py-1 pr-2"
			hitSlop={8}
			onPress={onPress}
		>
			{content}
		</Pressable>
	);
}
