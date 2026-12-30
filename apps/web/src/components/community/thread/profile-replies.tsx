"use client";

import type { ProfileReply } from "@updatenight/types";
import { useState } from "react";
import { HideDeleted } from "../hide-deleted";
import { ShowMore } from "../person/show-more";
import { usePersonRows } from "../person/use-person-rows";
import { ThreadItemHead } from "./thread-item-head";
import { ThreadPost, type ThreadViewer } from "./thread-post";

/**
 * A person's replies, as Threads lists them on a profile: each under what
 * it answers, the two joined by the thread line, with no box round them.
 * A tap on either opens its own page. `total` is the count on the tab; Show
 * more brings the rest.
 */
export function ProfileReplies({
	handle,
	replies,
	total,
	viewer,
}: {
	handle: string;
	replies: ProfileReply[];
	total: number;
	viewer: ThreadViewer | null;
}) {
	const [gone, setGone] = useState<string[]>([]);
	const { end, rows } = usePersonRows({
		first: replies,
		handle,
		list: "replies",
		total,
	});
	const shown = rows.filter(({ reply }) => !gone.includes(reply.id));
	return (
		<>
			{shown.length > 0 && (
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
			)}
			<ShowMore {...end} />
		</>
	);
}
