"use client";

import { buttonVariants } from "@updatenight/ui/components/button";
import { cn } from "@updatenight/ui/lib/utils";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { POST_ACTION } from "@/src/components/community/thread/post-actions";
import { loginHref } from "@/src/components/community/thread/thread-model";
import { LikeHeart } from "@/src/components/motion/like-heart";
import { RollingCount } from "@/src/components/motion/rolling-count";
import { apiPost } from "@/src/lib/api";

interface Vote {
	likeCount: number;
	liked: boolean;
}

/** The vote on a launch of today: the heart of a post, one per member. */
export function LaunchVote({
	authenticated,
	id,
	initial,
}: {
	authenticated: boolean;
	id: string;
	initial: Vote;
}) {
	const router = useRouter();
	const [vote, setVote] = useState(initial);
	const [busy, setBusy] = useState(false);

	async function toggle() {
		if (!authenticated) {
			router.push(loginHref("/launches"));
			return;
		}
		if (busy) {
			return;
		}
		// The heart answers the tap at once; the server's count settles it.
		const before = vote;
		setBusy(true);
		setVote({
			liked: !before.liked,
			likeCount: Math.max(0, before.likeCount + (before.liked ? -1 : 1)),
		});
		try {
			setVote(await apiPost<Vote>(`/api/launches/${id}/like`));
		} catch (error) {
			setVote(before);
			toast.error(error instanceof Error ? error.message : "Could not vote.");
		} finally {
			setBusy(false);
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
					: "text-foreground/50 hover:text-foreground"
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
