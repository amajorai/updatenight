import { Ionicons } from "@expo/vector-icons";
import { type Href, router } from "expo-router";
import { cn, useThemeColor, useToast } from "heroui-native";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { authClient } from "@/lib/auth-client";
import { compactNumber } from "@/lib/format";

/**
 * The heart under a post, story or entry. Signed out, it opens sign in.
 * The count moves at once and settles on what the server answers.
 */
export function LikeButton({
	liked,
	count,
	onToggle,
	label,
}: {
	liked: boolean;
	count: number;
	/** Saves what the person wants: liked, or not. */
	onToggle: (liked: boolean) => Promise<{ liked: boolean; likeCount: number }>;
	/** What is liked, for screen readers: "Like this story". */
	label: string;
}) {
	const { data: session } = authClient.useSession();
	const { toast } = useToast();
	const [state, setState] = useState({ liked, count });
	const [busy, setBusy] = useState(false);
	const muted = useThemeColor("muted");
	const danger = useThemeColor("danger");

	useEffect(() => {
		setState({ liked, count });
	}, [liked, count]);

	const press = async () => {
		if (!session?.user) {
			router.push("/sign-in" as Href);
			return;
		}
		if (busy) {
			return;
		}
		const before = state;
		setBusy(true);
		setState({
			liked: !before.liked,
			count: Math.max(0, before.count + (before.liked ? -1 : 1)),
		});
		try {
			const answer = await onToggle(!before.liked);
			setState({ liked: answer.liked, count: answer.likeCount });
		} catch (error) {
			setState(before);
			toast.show({
				variant: "danger",
				label:
					error instanceof Error && error.message
						? error.message
						: "Could not save your like.",
			});
		} finally {
			setBusy(false);
		}
	};

	return (
		<Pressable
			accessibilityLabel={state.liked ? `Unlike: ${label}` : label}
			accessibilityRole="button"
			accessibilityState={{ selected: state.liked }}
			className="flex-row items-center gap-1.5 py-1 pr-2"
			hitSlop={8}
			onPress={press}
		>
			<Ionicons
				color={state.liked ? danger : muted}
				name={state.liked ? "heart" : "heart-outline"}
				size={18}
			/>
			<Text
				className={cn("text-sm", state.liked ? "text-danger" : "text-muted")}
			>
				{state.count > 0 ? compactNumber(state.count) : "Like"}
			</Text>
		</Pressable>
	);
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
