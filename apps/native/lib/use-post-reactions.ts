import {
	type QueryClient,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import type { PostReaction } from "@updatenight/types/reactions";
import { useToast } from "heroui-native";

import {
	setAllowReactions,
	setPostLike,
	setPostReaction,
} from "@/lib/community-api";
import { errorWords } from "@/lib/error-words";
import { changePosts, withReactionsOf } from "@/lib/post-cache";
import { createReactionSender } from "@/lib/post-reactions";

/** One sender for each post, also when two screens show the same one. */
const senders = new Map<string, ReturnType<typeof createReactionSender>>();

function senderOf(client: QueryClient, postId: string) {
	const known = senders.get(postId);
	if (known) {
		return known;
	}
	const sender = createReactionSender({
		send: (emoji, on) => setPostReaction(postId, emoji, on),
		show: (reactions) =>
			changePosts(client, (post) =>
				post.id === postId && post.reactions ? { ...post, reactions } : post,
			),
	});
	senders.set(postId, sender);
	return sender;
}

/** Adds an emoji to a post or takes it back, on every screen at once. */
export function useReact(
	postId: string,
): (now: readonly PostReaction[], emoji: string, on: boolean) => void {
	const client = useQueryClient();
	const { toast } = useToast();
	return (now, emoji, on) => {
		senderOf(client, postId)(now, emoji, on, (error) =>
			toast.show({ variant: "danger", label: errorWords(error) }),
		);
	};
}

/** Saves a like of a post and shows it on every screen with that post. */
export function useSavePostLike(postId: string) {
	const client = useQueryClient();
	return async (liked: boolean) => {
		const answer = await setPostLike(postId, liked);
		changePosts(client, (post) =>
			post.id === postId
				? { ...post, liked: answer.liked, likeCount: answer.likeCount }
				: post,
		);
		return answer;
	};
}

/** Turns the reactions of the person's own post on or off. */
export function useAllowReactions(postId: string) {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (allow: boolean) => setAllowReactions(postId, allow),
		onSuccess: ({ allow, reactions = [] }) => {
			changePosts(client, (post) =>
				withReactionsOf(post, postId, allow ? reactions : null),
			);
			// The replies have theirs again too.
			if (allow) {
				client.invalidateQueries({ queryKey: ["post"] });
				client.invalidateQueries({ queryKey: ["replies"] });
			}
		},
	});
}
