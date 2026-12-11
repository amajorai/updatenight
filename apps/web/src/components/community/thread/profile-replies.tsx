"use client";

import type { ProfileReply } from "@updatenight/types";
import { useState } from "react";
import { ThreadItemHead } from "./thread-item-head";
import { ThreadPost, type ThreadViewer } from "./thread-post";

/**
 * A person's replies, as Threads lists them on a profile: each under what
 * it answers, the two joined by the thread line, with no box round them.
 * A tap on either opens its own page.
 */
export function ProfileReplies({
	replies,
	viewer,
}: {
	replies: ProfileReply[];
	viewer: ThreadViewer | null;
}) {
	const [gone, setGone] = useState<string[]>([]);
	const shown = replies.filter(({ reply }) => !gone.includes(reply.id));
	if (shown.length === 0) {
		return null;
	}
	return (
		<ol className="divide-y divide-border">
			{shown.map(({ item, parent, reply }) => (
				<li className="py-5 first:pt-1" key={reply.id}>
					{parent && (
						<ThreadPost line post={parent} variant="ancestor" viewer={viewer} />
					)}
					{!parent && item && <ThreadItemHead item={item} line />}
					<ThreadPost
						onGone={() => setGone((ids) => [...ids, reply.id])}
						post={reply}
						variant="reply"
						viewer={viewer}
					/>
				</li>
			))}
		</ol>
	);
}
