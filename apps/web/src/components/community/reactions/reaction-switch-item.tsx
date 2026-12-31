"use client";

import type { AllowReactionsAnswer, CommunityPost } from "@updatenight/types";
import { DropDrawerItem } from "@updatenight/ui/components/drop-drawer";
import { SmilePlus } from "lucide-react";
import { toast } from "sonner";
import { apiPut } from "@/src/lib/api";
import { problemText } from "@/src/lib/api-error";
import {
	postReactions,
	reactionSwitches,
	useLiveState,
} from "@/src/lib/live-state";

/**
 * In the menu of the author's own post or article: reactions on or off, for
 * it and its replies. Off hides the reactions there are; on brings them back.
 */
export function ReactionSwitchItem({
	post,
}: {
	post: Pick<CommunityPost, "id" | "reactions">;
}) {
	const { id } = post;
	const on = useLiveState(reactionSwitches, id) ?? post.reactions !== undefined;

	async function change() {
		try {
			const { allow, reactions } = await apiPut<AllowReactionsAnswer>(
				`/api/community/posts/${id}/allow-reactions`,
				{ allow: !on }
			);
			if (reactions) {
				postReactions.set(id, reactions);
			}
			reactionSwitches.set(id, allow);
			toast.success(allow ? "Reactions are on" : "Reactions are off");
		} catch (error) {
			toast.error(problemText(error, "Could not change reactions. Try again."));
		}
	}

	return (
		<DropDrawerItem onClick={change}>
			<SmilePlus aria-hidden="true" />
			{on ? "Turn off reactions" : "Allow reactions"}
		</DropDrawerItem>
	);
}
