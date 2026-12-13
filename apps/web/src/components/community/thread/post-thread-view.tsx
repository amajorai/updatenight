"use client";

import type { CommunityPost, PostThreadResult } from "@updatenight/types";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BackButton } from "@/src/components/back-button";
import { ThreadItemHead } from "./thread-item-head";
import { postPath } from "./thread-model";
import { ThreadPost, type ThreadViewer } from "./thread-post";
import { ThreadReplies } from "./thread-replies";

/** Where a page goes once its post is deleted: up the thread, or home. */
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
	const [post, setPost] = useState(result.post);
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

	function counted(sent: CommunityPost) {
		if (sent.replyToId === post.id) {
			setPost((current) => ({
				...current,
				replyCount: current.replyCount + 1,
			}));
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
				onGone={() => router.replace(above)}
				post={post}
				variant="focused"
				viewer={viewer}
			/>
			<div className="mt-3 border-border border-t pt-5 max-[768px]:pt-3" />
			<ThreadReplies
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
