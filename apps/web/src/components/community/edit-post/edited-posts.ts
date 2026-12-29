import type { CommunityPost } from "@updatenight/types";
import { useMemo } from "react";
import { createLiveState, useLiveState } from "@/src/lib/live-state";

/** What an edit can change in a post. */
export type PostEdit = Pick<CommunityPost, "attachments" | "body" | "tags">;

/** Posts and replies the viewer edited in this tab, by post id. */
export const editedPosts = createLiveState<PostEdit>();

/** The post as it reads after an edit the viewer made in this tab. */
export function useEditedPost<T extends CommunityPost>(post: T): T {
	const edit = useLiveState(editedPosts, post.id);
	return useMemo(() => (edit ? { ...post, ...edit } : post), [edit, post]);
}
