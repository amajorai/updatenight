/*
 * The rules of the posts saved with "Save draft", kept apart from React so
 * they can be tested on their own. They live in the account; what is in the
 * box right now is kept by drafts.ts.
 */

import {
	POST_DRAFT_MAX_COUNT,
	POST_DRAFT_MAX_LENGTH,
	type SavedPostDraft,
} from "@updatenight/types";
import { ApiError, isOfflineError } from "@/src/lib/api-error";
import { timeAgo } from "@/src/lib/time-ago";
import type { DraftBox } from "./use-dock-draft";

export const DRAFTS_PATH = "/api/community/drafts";

const HTTP_FULL = 409;
const HTTP_TOO_MANY = 429;

export function draftPath(key: string): string {
	return `${DRAFTS_PATH}/${encodeURIComponent(key)}`;
}

type DraftContent = Pick<DraftBox, "markdown" | "photos" | "type"> & {
	allowReactions?: boolean;
	projectId: string | null;
};

/** The body of `PUT /community/drafts/:key`, from the box or a saved draft. */
export function draftBody(draft: DraftContent) {
	return {
		...(draft.allowReactions && { allowReactions: true }),
		markdown: draft.markdown,
		photos: draft.photos.map(({ alt, id, name, url }) => ({
			alt,
			id,
			name,
			url,
		})),
		projectId: draft.projectId || null,
		type: draft.type,
	};
}

/** Whether two drafts say the same, so nothing has to be saved. */
export function sameDraft(one: DraftContent, other: DraftContent): boolean {
	const words = (draft: DraftContent) =>
		JSON.stringify({
			...draftBody(draft),
			markdown: draft.markdown.trim(),
		});
	return words(one) === words(other);
}

/** Why the box cannot be saved yet, in plain words, or null when it can. */
export function notReady(
	box: Pick<DraftBox, "markdown" | "photos">,
	photos: { busy: boolean; failed: boolean }
): string | null {
	if (photos.busy) {
		return "Wait until the photos have uploaded.";
	}
	if (photos.failed) {
		return "Remove the photo that did not upload first.";
	}
	if (box.markdown.trim() === "" && box.photos.length === 0) {
		return "Write something first.";
	}
	if (box.markdown.length > POST_DRAFT_MAX_LENGTH) {
		const limit = POST_DRAFT_MAX_LENGTH.toLocaleString("en-US");
		return `A draft holds up to ${limit} characters.`;
	}
	return null;
}

const FAILED = {
	delete: "The draft could not be deleted. Try again.",
	load: "Your drafts did not load.",
	save: "The draft could not be saved. Try again.",
} as const;

/** Plain words for a draft request that failed. */
export function draftProblem(
	error: unknown,
	action: keyof typeof FAILED
): string {
	if (isOfflineError(error) && error instanceof Error) {
		return error.message;
	}
	const status = error instanceof ApiError ? error.status : 0;
	if (action === "save" && status === HTTP_FULL) {
		return `You have ${POST_DRAFT_MAX_COUNT} drafts. Delete one to save another.`;
	}
	if (status === HTTP_TOO_MANY) {
		return "That was a lot in a short time. Try again later.";
	}
	return FAILED[action];
}

/** The list with this draft in it once, newest first. */
export function withDraft(
	drafts: readonly SavedPostDraft[],
	draft: SavedPostDraft
): SavedPostDraft[] {
	return [draft, ...withoutDraft(drafts, draft.key)].toSorted(
		(one, other) => Date.parse(other.savedAt) - Date.parse(one.savedAt)
	);
}

export function withoutDraft(
	drafts: readonly SavedPostDraft[],
	key: string
): SavedPostDraft[] {
	return drafts.filter((draft) => draft.key !== key);
}

/** The line under a draft: "Build update · 5m ago · 2 photos". */
export function savedLine(
	draft: SavedPostDraft,
	label: string,
	now: number
): string {
	const count = draft.photos.length;
	const photos = count === 1 ? "1 photo" : `${count} photos`;
	return [label, timeAgo(draft.savedAt, now), count > 0 ? photos : null]
		.filter(Boolean)
		.join(" · ");
}
