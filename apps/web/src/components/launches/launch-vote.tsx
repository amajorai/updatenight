"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { toast } from "sonner";
import {
	ACTION_COUNT,
	ACTION_ICON,
	POST_ACTION,
} from "@/src/components/community/thread/post-actions";
import { LikeHeart } from "@/src/components/motion/like-heart";
import { RollingCount } from "@/src/components/motion/rolling-count";
import { useAccountFirst } from "@/src/hooks/use-account-first";
import { ApiError, problemText } from "@/src/lib/api-error";
import { launchVotes, useLiveState } from "@/src/lib/live-state";
import {
	type LikeState,
	pressedLike,
	sendLike,
	voteShown,
} from "@/src/lib/send-like";

/** The vote on a launch of today: the heart of a post, one per member. A visitor signs up first. */
export function LaunchVote({
	authenticated,
	id,
	initial,
}: {
	authenticated: boolean;
	id: string;
	initial: LikeState;
}) {
	const accountFirst = useAccountFirst();
	// The vote stays when Back replays the page from before it.
	const vote = voteShown(initial, useLiveState(launchVotes, id));
	const setVote = (next: LikeState) =>
		launchVotes.set(id, { from: initial, vote: next });

	async function toggle() {
		if (!authenticated) {
			accountFirst({ do: "vote", id });
			return;
		}
		// The heart answers the tap at once; the server's count settles it.
		const pressed = pressedLike(vote);
		setVote(pressed);
		try {
			await sendLike(`/api/launches/${id}/like`, vote, pressed.liked, setVote);
		} catch (error) {
			// The session ended.
			if (error instanceof ApiError && error.status === 401) {
				accountFirst({ do: "vote", id }, { page: "login" });
				return;
			}
			toast.error(problemText(error, "Could not count your vote. Try again."));
		}
	}

	return (
		<button
			aria-pressed={vote.liked}
			className={cn(
				buttonVariants({ size: "sm", variant: "ghost" }),
				POST_ACTION
			)}
			onClick={toggle}
			type="button"
		>
			<LikeHeart
				className={cn(ACTION_ICON, vote.liked && "text-rose-600")}
				liked={vote.liked}
			/>
			<RollingCount className={ACTION_COUNT} value={vote.likeCount} />
			<span className="sr-only">{vote.likeCount === 1 ? "vote" : "votes"}</span>
		</button>
	);
}
