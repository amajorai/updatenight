"use client";

import type { CommunityPost, PostThreadResult } from "@updatenight/types";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { BackButton } from "@/src/components/back-button";
import { leavePost } from "@/src/lib/leave-post";
import { moveReplyCount } from "@/src/lib/live-state";
import { PostActivityButton } from "../insights/post-activity";
import { ThreadItemHead } from "./thread-item-head";
import { postExcerpt, postPath } from "./thread-model";
import { ThreadPost, type ThreadViewer, useGone } from "./thread-post";
import { ThreadReplies } from "./thread-replies";

/** Where Back goes with no page before: up the thread, or home. */
function pageAbove(result: PostThreadResult): string {
	const { post } = result;
	if (post.replyToId) {
		return postPath(post.replyToId);
	}
	return result.item?.path ?? "/";
}

/**
 * A post's own page, as Threads and X lay it out: what it answers above it
 * joined by the thread line, the post itself a little larger, then its
 * replies, with the floating composer to answer them.
 */
export function PostThreadView({
	insights,
	result,
	viewer,
}: {
	/** The post's numbers, given to its author only. */
	insights?: ReactNode;
	result: PostThreadResult;
	viewer: ThreadViewer | null;
}) {
	const router = useRouter();
	const post = result.post;
	const { ancestors } = result;
	const gone = useGone(post);
	const above = pageAbove(result);
	const path = postPath(post.id);

	/** One reply more or less under these posts, which stand above it. */
	function moveCounts(posts: CommunityPost[], change: 1 | -1) {
		for (const one of posts) {
			if (!one.gone) {
				moveReplyCount(one.id, one.replyCount, change);
			}
		}
	}

	return (
		<div className="flex min-h-full flex-col">
			<div className="mb-4 flex items-center gap-2">
				<BackButton fallback={above} />
				<h1 className="font-semibold text-[17px] text-foreground">
					{post.type === "reply" ? "Reply" : "Post"}
				</h1>
			</div>
			{result.item && <ThreadItemHead item={result.item} line />}
			{ancestors.map((ancestor, at) => (
				<ThreadPost
					key={ancestor.id}
					line
					onGone={(why) => {
						if (why === "deleted") {
							moveCounts(ancestors.slice(0, at), -1);
						}
					}}
					post={ancestor}
					variant="ancestor"
					viewer={viewer}
				/>
			))}
			<ThreadPost
				onGone={(why) => {
					if (why === "deleted") {
						moveCounts(ancestors, -1);
					}
					leavePost(router, { above, path });
				}}
				post={post}
				variant="focused"
				viewer={viewer}
			/>
			{/* From 1280px the insights stand in the right column. */}
			{insights && <div className="mt-6 xl:hidden">{insights}</div>}
			{/* Nobody can answer a post that waits for review. */}
			{!post.held && (
				<ThreadReplies
					closed={Boolean(gone)}
					count={post.replyCount}
					headingAction={
						insights ? (
							<PostActivityButton
								id={post.id}
								preview={postExcerpt(post.body, 200)}
							/>
						) : undefined
					}
					initial={result.replies}
					onCount={(change) => moveCounts(ancestors, change)}
					place={{
						focused: {
							handle: post.author.handle,
							id: post.id,
							isReply: post.type === "reply",
						},
						kind: "post",
					}}
					returnTo={path}
					showEmptyHeading={Boolean(insights)}
					source={{ id: post.id, kind: "post" }}
					viewer={viewer}
				/>
			)}
		</div>
	);
}
