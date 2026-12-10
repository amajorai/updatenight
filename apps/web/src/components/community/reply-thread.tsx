"use client";

import type { CommunityAuthor, CommunityComment } from "@updatenight/types";
import { useMemo } from "react";
import { Skeleton } from "skullet/react";
import { FeedReply } from "./feed-reply";
import {
	groupThreads,
	type ThreadReply,
	viewRepliesLabel,
} from "./reply-thread-model";
import type { PostThread } from "./use-post-thread";

/** The text button that opens or folds the answers of a reply. */
const FOLD_BUTTON =
	"relative flex items-center gap-3 rounded-full font-semibold text-[12.5px] text-foreground/50 outline-none transition-colors before:h-px before:w-6 before:bg-foreground/25 after:absolute after:-inset-y-3 after:inset-x-0 after:content-[''] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** The shape the skeleton is measured from while the replies load; its words never show. */
const SAMPLE: ThreadReply[] = [1, 2, 3].map((n) => ({
	author: { handle: "", name: "Builder name" },
	body:
		n === 2
			? "A reply that runs over a couple of lines, the way most of them do."
			: "A short reply.",
	createdAt: new Date(0).toISOString(),
	id: `sample-${n}`,
	// Drawn like a reply on its way: no links, so nothing is fetched for it.
	pending: true,
}));

/**
 * The replies of a post as threads, as on Instagram: each reply to the post,
 * with the answers to it folded behind "View N replies" until opened. A
 * thread the viewer just answered into opens by itself.
 */
export function ReplyThread({
	authenticated,
	onError,
	onReply,
	postAuthor,
	postId,
	thread,
}: {
	authenticated: boolean;
	onError?: (message: string) => void;
	/** Answers a reply; left out for a visitor, who cannot answer. */
	onReply?: (reply: CommunityComment) => void;
	postAuthor: CommunityAuthor;
	postId: string;
	thread: PostThread;
}) {
	const known = useMemo(
		() =>
			new Set(
				[postAuthor.handle, ...thread.replies.map((r) => r.author.handle)]
					.filter(Boolean)
					.map((handle) => handle.toLowerCase())
			),
		[postAuthor.handle, thread.replies]
	);
	const loading = thread.load === "idle" || thread.load === "loading";

	return (
		<Skeleton
			data={loading ? null : thread.replies}
			label="Loading replies"
			sample={SAMPLE}
		>
			{(replies) => (
				<ReplyGroups
					authenticated={authenticated}
					known={known}
					onError={onError}
					onReply={onReply}
					postAuthor={postAuthor}
					postId={postId}
					replies={replies}
					thread={thread}
				/>
			)}
		</Skeleton>
	);
}

function ReplyGroups({
	authenticated,
	known,
	onError,
	onReply,
	postAuthor,
	postId,
	replies,
	thread,
}: {
	authenticated: boolean;
	known: ReadonlySet<string>;
	onError?: (message: string) => void;
	onReply?: (reply: CommunityComment) => void;
	postAuthor: CommunityAuthor;
	postId: string;
	replies: ThreadReply[];
	thread: PostThread;
}) {
	const groups = groupThreads(replies);
	const row = (reply: ThreadReply) => (
		<FeedReply
			authenticated={authenticated}
			initialReply={reply}
			key={reply.id}
			known={known}
			onError={onError}
			onReply={onReply}
			postAuthor={postAuthor}
			postId={postId}
		/>
	);

	return (
		<ul className="space-y-2.5">
			{groups.map(({ answers, root }) => {
				const open = thread.open.has(root.id);
				return (
					<li key={root.id}>
						<ul>{row(root)}</ul>
						{answers.length > 0 && (
							<div className="mt-1.5 ml-9.5">
								{open && <ul className="mb-2 space-y-2">{answers.map(row)}</ul>}
								<button
									aria-expanded={open}
									className={FOLD_BUTTON}
									onClick={() => thread.openThread(root.id, !open)}
									type="button"
								>
									{open ? "Hide replies" : viewRepliesLabel(answers.length)}
								</button>
							</div>
						)}
					</li>
				);
			})}
		</ul>
	);
}

/** Said when the rest of the replies did not load, with a way to try again. */
export function ThreadLoadError({ thread }: { thread: PostThread }) {
	if (thread.load !== "error") {
		return null;
	}
	return (
		<p className="mt-3 flex items-center gap-3 text-[13px] text-foreground/60">
			Could not load every reply.
			<button
				className="relative font-semibold text-foreground underline-offset-4 outline-none after:absolute after:-inset-3 after:content-[''] hover:underline focus-visible:ring-2 focus-visible:ring-ring"
				onClick={thread.fetchAll}
				type="button"
			>
				Try again
			</button>
		</p>
	);
}
