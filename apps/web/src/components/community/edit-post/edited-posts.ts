import type { CommunityPost } from "@updatenight/types";
import { useMemo } from "react";
import { createLiveState, useLiveState } from "@/src/lib/live-state";

/** What an edit can change in a post, and that it was edited. */
export type PostEdit = Pick<
	CommunityPost,
	"attachments" | "body" | "edited" | "tags"
>;

/** Posts and replies the viewer edited in this tab, by post id. */
export const editedPosts = createLiveState<PostEdit>();

/** What the server answered to an edit; `undefined` takes a photo list off. */
export function rememberEdit(saved: CommunityPost) {
	const { attachments, body, edited, id, tags } = saved;
	editedPosts.set(id, { attachments, body, edited, tags });
}

/** The post as it reads after an edit the viewer made in this tab. */
export function useEditedPost<T extends CommunityPost>(post: T): T {
	const edit = useLiveState(editedPosts, post.id);
	return useMemo(() => (edit ? { ...post, ...edit } : post), [edit, post]);
}
