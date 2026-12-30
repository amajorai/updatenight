"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { POST_ACTION } from "@/src/components/community/thread/post-actions";
import { loginHref } from "@/src/components/community/thread/thread-model";
import { LikeHeart } from "@/src/components/motion/like-heart";
import { RollingCount } from "@/src/components/motion/rolling-count";
import { problemText } from "@/src/lib/api-error";
import { launchVotes, useLiveState } from "@/src/lib/live-state";
import {
	type LikeState,
	pressedLike,
	sendLike,
	voteShown,
} from "@/src/lib/send-like";

/** The vote on a launch of today: the heart of a post, one per member. */
export function LaunchVote({
	authenticated,
	id,
	initial,
}: {
	authenticated: boolean;
	id: string;
	initial: LikeState;
}) {
	const router = useRouter();
	// The vote stays when Back replays the page from before it.
	const vote = voteShown(initial, useLiveState(launchVotes, id));
	const setVote = (next: LikeState) =>
		launchVotes.set(id, { from: initial, vote: next });

	async function toggle() {
		if (!authenticated) {
			router.push(loginHref("/launches"));
			return;
		}
		// The heart answers the tap at once; the server's count settles it.
		const pressed = pressedLike(vote);
		setVote(pressed);
		try {
			await sendLike(`/api/launches/${id}/like`, vote, pressed.liked, setVote);
		} catch (error) {
			toast.error(problemText(error, "Could not count your vote. Try again."));
		}
	}

	return (
		<button
			aria-pressed={vote.liked}
			className={cn(
				buttonVariants({ size: "sm", variant: "ghost" }),
				POST_ACTION,
				vote.liked
					? "text-rose-600 hover:text-rose-600"
					: "text-foreground/60 hover:text-foreground"
			)}
			onClick={toggle}
			type="button"
		>
			<LikeHeart className="size-4" liked={vote.liked} />
			<RollingCount value={vote.likeCount} />
			<span className="sr-only">{vote.likeCount === 1 ? "vote" : "votes"}</span>
		</button>
	);
}
