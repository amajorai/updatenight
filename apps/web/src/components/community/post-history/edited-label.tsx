"use client";

import type { CommunityPost } from "@updatenight/types";
import { TimeAgo } from "@/src/components/time-ago";
import { openPostHistory } from "./history-address";

/**
 * "Edited 5m ago" under the name of whoever wrote a post or reply; it opens
 * the edit history. Nothing for a post that was never edited.
 */
export function EditedLabel({
	post,
}: {
	post: Pick<CommunityPost, "edited" | "id">;
}) {
	const { edited, id } = post;
	if (!edited) {
		return null;
	}
	return (
		<button
			aria-haspopup="dialog"
			className="mt-0.5 block w-fit rounded-sm pointer-coarse:py-1 text-left text-[13px] text-foreground/45 leading-5 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
			data-edited=""
			onClick={() => openPostHistory(id)}
			type="button"
		>
			{edited.byModerator ? "Edited by a moderator" : "Edited"}{" "}
			<TimeAgo className="cursor-pointer" value={edited.at} />
		</button>
	);
}
