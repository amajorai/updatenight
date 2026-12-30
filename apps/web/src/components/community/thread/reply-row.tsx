"use client";

import type {
	CommunityPost,
	ReplyAnswersPage,
	ThreadReply,
} from "@updatenight/types";
import { cn } from "@updatenight/ui/lib/utils";
import { useState } from "react";
import { toast } from "sonner";
import { apiGet } from "@/src/lib/api";
import type { GoneWhy } from "@/src/lib/live-state";
import {
	ANSWERS_STEP,
	answersOffset,
	type GonePosts,
	groupTotal,
	replyingToOf,
	shownGroup,
} from "./thread-groups";
import { moreRepliesLabel } from "./thread-model";
import { ThreadPost, type ThreadViewer } from "./thread-post";

/** The look of "View more replies" and the other words to press in a list. */
export const MORE =
	"inline-flex items-center rounded-full font-semibold text-[14px] text-foreground/60 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11";

/**
 * A direct reply with its group one step in: every answer under it at any
 * depth, oldest first, the first two shown and the rest opened in place.
 * The thread line runs beside the group and ends with it.
 */
export function ReplyRow({
	fresh: sentHere,
	gone,
	inDock,
	known,
	onGone,
	reply,
	sent,
	viewer,
}: {
	/** The viewer just sent this reply: it fades in. */
	fresh: boolean;
	gone: GonePosts;
	/** The page has the composer: the reply buttons answer there. */
	inDock: boolean;
	/** Every post the list shows, by id, for counting a new answer. */
	known: Map<string, CommunityPost>;
	/** The viewer deleted or reported this reply or an answer of its group. */
	onGone: (post: CommunityPost, why: GoneWhy) => void;
	reply: ThreadReply;
	sent: CommunityPost[];
	viewer: ThreadViewer | null;
}) {
	const [extra, setExtra] = useState<CommunityPost[]>([]);
	const [open, setOpen] = useState(false);
	const [total, setTotal] = useState(reply.preview.length + reply.moreReplies);
	const [loading, setLoading] = useState(false);
	const group = shownGroup({ extra, gone, open, reply, sent, total });
	const { answers } = group;
	const loaded = [...reply.preview, ...extra];
	const fresh = new Set(sent.map((post) => post.id));
	known.set(reply.post.id, reply.post);
	for (const answer of [...loaded, ...answers]) {
		known.set(answer.id, answer);
	}

	async function viewMore() {
		if (!open && extra.length > 0) {
			setOpen(true);
			return;
		}
		setLoading(true);
		try {
			const offset = answersOffset(loaded, gone);
			const next = await apiGet<ReplyAnswersPage>(
				`/api/community/posts/${reply.post.id}/answers?offset=${offset}&limit=${ANSWERS_STEP}`
			);
			const have = new Set(loaded.map((post) => post.id));
			const more = next.items.filter((post) => !have.has(post.id));
			setExtra([...extra, ...more]);
			setTotal(
				groupTotal({
					gone,
					loaded: [...loaded, ...more],
					next,
					replyId: reply.post.id,
					sent,
				})
			);
			setOpen(true);
		} catch {
			toast.error("Could not load more replies.");
		} finally {
			setLoading(false);
		}
	}

	const answered = answers.length > 0 || group.left > 0;
	return (
		<li className={cn(sentHere && "un-reply-in")}>
			<ThreadPost
				line={answered}
				onGone={(why) => onGone(reply.post, why)}
				post={reply.post}
				replyInDock={inDock}
				variant="reply"
				viewer={viewer}
			>
				{answers.length > 0 && (
					<ol className="mt-4 space-y-4">
						{answers.map((answer) => (
							<li
								className={cn(fresh.has(answer.id) && "un-reply-in")}
								key={answer.id}
							>
								<ThreadPost
									onGone={(why) => onGone(answer, why)}
									post={answer}
									replyInDock={inDock}
									replyingTo={replyingToOf(answer, reply.post.id, answers)}
									variant="nested"
									viewer={viewer}
								/>
							</li>
						))}
					</ol>
				)}
				{(group.left > 0 || group.canHide) && (
					<button
						aria-expanded={group.left === 0}
						className={cn(MORE, answers.length > 0 ? "mt-2" : "mt-3")}
						disabled={loading}
						onClick={group.left > 0 ? viewMore : () => setOpen(false)}
						type="button"
					>
						{group.left > 0 &&
							(loading ? "Loading..." : moreRepliesLabel(group.left))}
						{group.left === 0 && "Hide replies"}
					</button>
				)}
			</ThreadPost>
		</li>
	);
}
