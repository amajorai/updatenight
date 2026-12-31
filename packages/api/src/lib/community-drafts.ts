import type { PostDraftRecord } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { POST_DRAFT_MAX_COUNT, type SavedPostDraft } from "@updatenight/types";
import type { PostDraftInput } from "./community-schemas.ts";

/**
 * The posts a member saved to finish later. Every read and write here names
 * the writer, so nobody else ever reaches a draft.
 */

function savedDraft(draft: PostDraftRecord): SavedPostDraft {
	return {
		...(draft.allowReactions && { allowReactions: true }),
		key: draft.key,
		markdown: draft.markdown,
		photos: draft.photos.map(({ alt, id, name, url }) => ({
			alt,
			id,
			name,
			url,
		})),
		projectId: draft.projectId ?? null,
		savedAt: draft.savedAt.toISOString(),
		type: draft.type,
	};
}

/** The member's drafts, newest first. */
export async function listPostDrafts(
	userId: string
): Promise<SavedPostDraft[]> {
	const { PostDraft } = await import("@updatenight/db");
	const drafts = await PostDraft.find({ userId })
		.sort({ savedAt: -1, _id: -1 })
		.limit(POST_DRAFT_MAX_COUNT)
		.lean<PostDraftRecord[]>();
	return drafts.map(savedDraft);
}

/**
 * Saves the draft under its key: the first save adds it, a later one changes
 * it. Answers null when the member has no room for another draft.
 */
export async function savePostDraft(
	userId: string,
	key: string,
	input: PostDraftInput
): Promise<SavedPostDraft | null> {
	const { PostDraft } = await import("@updatenight/db");
	const own = { key, userId };
	const isNew = !(await PostDraft.exists(own));
	if (
		isNew &&
		(await PostDraft.countDocuments({ userId })) >= POST_DRAFT_MAX_COUNT
	) {
		return null;
	}
	const savedAt = new Date();
	const write = async () => {
		const saved = await PostDraft.findOneAndUpdate(
			own,
			{ $set: { ...input, savedAt } },
			{ new: true, upsert: true }
		).lean<PostDraftRecord | null>();
		if (!saved) {
			throw new Error("The database did not answer with the draft.");
		}
		return savedDraft(saved);
	};
	const saved = await write().catch((error: unknown) => {
		// Two first saves at once: the other one added the draft, so this one
		// changes it.
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		return write();
	});
	// Two new drafts at once can both find the last place free, so a new one
	// looks again. `savedAt` spares a draft that was saved once more since.
	if (
		isNew &&
		(await PostDraft.countDocuments({ userId })) > POST_DRAFT_MAX_COUNT
	) {
		await PostDraft.deleteOne({ ...own, savedAt });
		return null;
	}
	return saved;
}

/** Deletes the member's draft. A draft that is already gone is fine. */
export async function deletePostDraft(
	userId: string,
	key: string
): Promise<void> {
	const { PostDraft } = await import("@updatenight/db");
	await PostDraft.deleteOne({ key, userId });
}

/**
 * Deletes the draft a post was written from, once it is posted. False when
 * that failed: the post stands, and its writer is told the draft is left.
 */
export async function removePostedDraft(
	userId: string,
	key: string
): Promise<boolean> {
	try {
		await deletePostDraft(userId, key);
		return true;
	} catch (error) {
		console.error(
			"[community] A posted draft could not be deleted.",
			error instanceof Error ? error.name : "unknown error"
		);
		return false;
	}
}
