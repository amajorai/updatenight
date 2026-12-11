"use client";

import type {
	CommunityPost,
	ItemRepliesResult,
	ReplyTargetType,
	ThreadRepliesPage,
	ThreadReply,
} from "@updatenight/types";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { apiGet } from "@/src/lib/api";
import { InlineReplyComposer, PhoneReplyBar } from "./reply-composer";
import {
	moreRepliesLabel,
	nextPageNumber,
	postPath,
	type ReplyTo,
	repliesLeft,
	withNextPage,
	withSentReply,
} from "./thread-model";
import { ThreadPost, type ThreadViewer } from "./thread-post";

/** Whose replies the list shows: a post's, or a news story's or entry's. */
export type RepliesSource =
	| { id: string; kind: "post" }
	| { id: string; itemType: ReplyTargetType; kind: "item" };

const MORE =
	"rounded-full font-medium text-[14px] text-foreground/60 outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";

async function loadPage(
	source: RepliesSource,
	page: number,
	limit: number
): Promise<ThreadRepliesPage> {
	const query = `page=${page}&limit=${limit}`;
	if (source.kind === "post") {
		return await apiGet<ThreadRepliesPage>(
			`/api/community/posts/${source.id}/replies?${query}`
		);
	}
	const result = await apiGet<ItemRepliesResult>(
		`/api/community/items/${source.itemType}/${source.id}/replies?${query}`
	);
	return result.replies;
}

function replyToOf(source: RepliesSource): ReplyTo {
	return source.kind === "post"
		? { replyToId: source.id }
		: { target: { itemId: source.id, itemType: source.itemType } };
}

/**
 * A direct reply with its first answers one step in, and a link to the
 * rest of its answers on its own page. Never deeper than one step: an
 * answer to an answer shows on the answer's page.
 */
function ReplyRow({
	reply,
	viewer,
}: {
	reply: ThreadReply;
	viewer: ThreadViewer | null;
}) {
	const [gone, setGone] = useState(false);
	const [hidden, setHidden] = useState<string[]>([]);
	if (gone) {
		return null;
	}
	const preview = reply.preview.filter((post) => !hidden.includes(post.id));
	const answered = preview.length > 0 || reply.moreReplies > 0;
	return (
		<li>
			<ThreadPost
				line={answered}
				onGone={() => setGone(true)}
				post={reply.post}
				variant="reply"
				viewer={viewer}
			>
				{preview.length > 0 && (
					<ol className="mt-4 space-y-4">
						{preview.map((answer) => (
							<li key={answer.id}>
								<ThreadPost
									onGone={() => setHidden((ids) => [...ids, answer.id])}
									post={answer}
									variant="nested"
									viewer={viewer}
								/>
							</li>
						))}
					</ol>
				)}
				{reply.moreReplies > 0 && (
					<Link
						className={`${MORE} mt-3 inline-flex`}
						href={postPath(reply.post.id)}
					>
						{moreRepliesLabel(reply.moreReplies)}
					</Link>
				)}
			</ThreadPost>
		</li>
	);
}

/**
 * The replies of a post or an item, as Threads lists them: flat, oldest
 * first, each with its first answers one step in. A wide screen writes at
 * the top of the list; a phone writes in the bar at the foot of the screen.
 * With no replies only the reply box shows. Put it last in its column, so
 * the phone's bar sticks.
 */
export function ThreadReplies({
	initial,
	label,
	onSent,
	returnTo,
	source,
	viewer,
}: {
	initial: ThreadRepliesPage;
	/** Whom the replies answer, as the reply box says it: "@ada", a title. */
	label: string;
	/** A reply was sent from here. */
	onSent?: (post: CommunityPost) => void;
	returnTo: string;
	source: RepliesSource;
	viewer: ThreadViewer | null;
}) {
	const [page, setPage] = useState(initial);
	const [loading, setLoading] = useState(false);
	const left = repliesLeft(page);
	const form = {
		label,
		onSent: (post: CommunityPost) => {
			setPage((current) => withSentReply(current, post));
			onSent?.(post);
		},
		returnTo,
		to: replyToOf(source),
		viewer,
	};

	async function showMore() {
		setLoading(true);
		try {
			const next = await loadPage(
				source,
				nextPageNumber(page),
				Math.max(1, page.limit)
			);
			setPage((current) => withNextPage(current, next));
		} catch {
			toast.error("Could not load more replies.");
		} finally {
			setLoading(false);
		}
	}

	return (
		<>
			<InlineReplyComposer {...form} />
			{page.items.length > 0 && (
				<ol aria-label="Replies" className="mt-6 space-y-6 max-[768px]:mt-2">
					{page.items.map((reply) => (
						<ReplyRow key={reply.post.id} reply={reply} viewer={viewer} />
					))}
				</ol>
			)}
			{left > 0 && (
				<button
					className={`${MORE} mt-6 ml-[52px]`}
					disabled={loading}
					onClick={showMore}
					type="button"
				>
					{loading ? "Loading..." : moreRepliesLabel(left)}
				</button>
			)}
			<PhoneReplyBar {...form} />
		</>
	);
}
