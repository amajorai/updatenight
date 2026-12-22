"use client";

import type { CommunityPost, PostThreadResult } from "@updatenight/types";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackButton } from "@/src/components/back-button";
import { leavePost } from "@/src/lib/leave-post";
import { postReplyCounts } from "@/src/lib/live-state";
import { ThreadItemHead } from "./thread-item-head";
import { postPath } from "./thread-model";
import { ThreadPost, type ThreadViewer } from "./thread-post";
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
	result,
	viewer,
}: {
	result: PostThreadResult;
	viewer: ThreadViewer | null;
}) {
	const router = useRouter();
	const post = result.post;
	const [ancestors, setAncestors] = useState(result.ancestors);
	const above = pageAbove(result);
	const path = postPath(post.id);

	function forget(id: string) {
		setAncestors((list) =>
			list.map((item) =>
				item.id === id ? { ...item, gone: "deleted" as const } : item
			)
		);
	}

	// A reply sent here sits under every post above this one too.
	function counted(_sent: CommunityPost) {
		for (const above of ancestors) {
			if (!above.gone) {
				postReplyCounts.set(
					above.id,
					(postReplyCounts.get(above.id) ?? above.replyCount) + 1
				);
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
			{ancestors.map((ancestor) => (
				<ThreadPost
					key={ancestor.id}
					line
					onGone={() => forget(ancestor.id)}
					post={ancestor}
					variant="ancestor"
					viewer={viewer}
				/>
			))}
			<ThreadPost
				onGone={() => leavePost(router, { above, path })}
				post={post}
				variant="focused"
				viewer={viewer}
			/>
			<ThreadReplies
				count={post.replyCount}
				initial={result.replies}
				onSent={counted}
				place={{
					focused: {
						handle: post.author.handle,
						id: post.id,
						isReply: post.type === "reply",
					},
					kind: "post",
				}}
				returnTo={path}
				source={{ id: post.id, kind: "post" }}
				viewer={viewer}
			/>
		</div>
	);
}
