"use client";

import type { ProfileReply } from "@updatenight/types";
import { useState } from "react";
import { HideDeleted } from "../hide-deleted";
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
		<ol className="space-y-6 pt-1">
			{shown.map(({ item, parent, reply }) => (
				<HideDeleted key={reply.id} postId={reply.id}>
					<li>
						{parent && (
							<ThreadPost
								line
								post={parent}
								variant="ancestor"
								viewer={viewer}
							/>
						)}
						{!parent && item && <ThreadItemHead item={item} line />}
						<ThreadPost
							onGone={() => setGone((ids) => [...ids, reply.id])}
							post={reply}
							variant="reply"
							viewer={viewer}
						/>
					</li>
				</HideDeleted>
			))}
		</ol>
	);
}
