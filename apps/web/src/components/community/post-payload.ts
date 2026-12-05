import type { CommunityPost } from "@updatenight/types";
import { hashtagsOf } from "@/src/lib/post-markdown";
import type { PostDraft } from "./post-editor";
import { attachmentsOf, type PendingPhoto } from "./post-photos/photo-rules";

/**
 * The body of `POST /community/feed` for what is in the composer. Hashtags in
 * the text become the tags; uploaded photos go along in the order they were
 * added, with their description when there is one.
 */
export function buildPostPayload({
	draft,
	photos,
	projectId,
	type,
}: {
	draft: PostDraft;
	photos: readonly PendingPhoto[];
	projectId: string;
	type: CommunityPost["type"];
}) {
	const attachments = attachmentsOf(photos);
	return {
		body: draft.markdown,
		projectId: projectId || undefined,
		tags: hashtagsOf(draft.text),
		type,
		...(attachments.length > 0 && { attachments }),
	};
}
