import {
	fromPostMarkdown,
	hashtagsOf,
	MAX_POST_TAGS,
	toPlainText,
} from "@/src/lib/post-markdown";
import type { PostDraft } from "../post-editor";
import {
	attachmentsOf,
	type KeptPhoto,
	type PendingPhoto,
	type PostAttachmentInput,
} from "../post-photos/photo-rules";
import type { PostEdit } from "./edited-posts";

/** The photos of a post, ready for the strip of the editor. */
export function photosOfPost(post: PostEdit): KeptPhoto[] {
	return (post.attachments ?? []).map(({ alt, id, url }, index) => ({
		alt,
		id,
		name: `Photo ${index + 1}`,
		// The post holds it, so taking it off here deletes nothing.
		saved: true,
		url,
	}));
}

/** Whether the photos, their order or their descriptions are not the post's. */
export function photosChanged(
	photos: readonly PendingPhoto[],
	post: PostEdit
): boolean {
	const before = post.attachments ?? [];
	return (
		photos.length !== before.length ||
		photos.some(
			(photo, index) =>
				photo.status !== "ready" ||
				photo.id !== before[index]?.id ||
				photo.alt.trim() !== before[index]?.alt
		)
	);
}

/**
 * The body of `PATCH /community/posts/:id`. The photos go along only when
 * they changed, so an edit of the words can never lose one. Tags follow the
 * hashtags of the new words; tags that were never in the words stay.
 */
export function buildEditPayload(
	draft: PostDraft,
	photos: readonly PendingPhoto[],
	post: PostEdit
): { attachments?: PostAttachmentInput[]; body: string; tags: string[] } {
	// Read as the composer reads them: a bold "**#launch**" is a hashtag too.
	const before = toPlainText(fromPostMarkdown(post.body, { mentions: true }));
	const written = new Set(hashtagsOf(before));
	const apart = post.tags.filter((tag) => !written.has(tag));
	const tags = [...new Set([...apart, ...hashtagsOf(draft.text)])];
	return {
		body: draft.markdown,
		tags: tags.slice(0, MAX_POST_TAGS),
		...(photosChanged(photos, post) && { attachments: attachmentsOf(photos) }),
	};
}
