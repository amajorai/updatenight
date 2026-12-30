import type { CommunityPostRecord } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import type { PostAttachment } from "@updatenight/types";

/**
 * The one way a post or reply changes after it was posted. The database has
 * no transactions, so the order keeps it safe: the version that is there now
 * is saved first, and only then does the new one take its place, on the
 * condition that nobody else changed the post in between. When a step fails
 * the post still reads as before; a version saved for nothing is the version
 * the post still has, and the next edit uses it.
 */

/** An edit by the author this soon after posting is a quick fix. */
export const QUICK_EDIT_MS = 2 * 60 * 1000;

/** The most versions a post keeps, with the one it shows now. */
export const MAX_VERSIONS = 50;

/** Said when others kept changing the post meanwhile. */
export const POST_BUSY = "This post was changed at the same time. Try again.";

/** Said to an author whose words a moderator changed. */
export const POST_MODERATED =
	"A moderator edited this, so you can't change it. You can still delete it.";

/** How often a change starts again when others change the post meanwhile. */
const MAX_TRIES = 5;

/** What a saved version is made of. */
export type VersionedPost = Pick<
	CommunityPostRecord,
	| "_id"
	| "attachments"
	| "authorHandle"
	| "authorId"
	| "authorName"
	| "body"
	| "createdAt"
	| "edit"
	| "tags"
	| "type"
>;

export interface PostChange {
	/** Who changes the post. */
	by: string;
	/** A moderator changes it, not the author. */
	byStaff: boolean;
	/** The new content; what is left out stays as it is. */
	change: {
		attachments?: PostAttachment[];
		body?: string;
		tags?: string[];
		type?: CommunityPostRecord["type"];
	};
	/** Finds the post while the change is allowed. */
	where: Record<string, unknown>;
}

export type PostChangeResult =
	| { state: "busy" | "gone" | "moderated" }
	| { changed: boolean; post: CommunityPostRecord; state: "saved" };

/** Matches the post only while it still has the version that was read. */
export function atVersion(
	post: Pick<CommunityPostRecord, "edit">
): Record<string, unknown> {
	return post.edit ? { "edit.version": post.edit.version } : { edit: null };
}

/**
 * Saves the version a post has now. Another change that saved it already, or
 * one that failed after this step, saved the same words, so that is fine.
 */
export async function keepVersion(post: VersionedPost): Promise<void> {
	const { PostRevision } = await import("@updatenight/db");
	const { edit } = post;
	try {
		await PostRevision.create({
			at: edit?.at ?? post.createdAt,
			attachments: post.attachments ?? [],
			authorHandle: post.authorHandle,
			authorId: post.authorId,
			authorName: post.authorName,
			body: post.body,
			by: edit?.by ?? post.authorId,
			byStaff: edit?.byStaff ?? false,
			postId: post._id.toString(),
			quick: edit ? edit.version === edit.original : false,
			tags: post.tags,
			type: post.type,
			version: edit?.version ?? 0,
		});
	} catch (error) {
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
	}
}

function sameContent(post: VersionedPost, change: PostChange["change"]) {
	const read = (from: PostChange["change"]) =>
		JSON.stringify([
			from.body ?? post.body,
			from.tags ?? post.tags,
			from.type ?? post.type,
			(from.attachments ?? post.attachments ?? []).map(({ alt, id }) => [
				alt,
				id,
			]),
		]);
	return read({}) === read(change);
}

/** The place of the next version in the history of the post. */
function nextEdit(post: VersionedPost, { by, byStaff }: PostChange) {
	const now = new Date();
	const last = post.edit?.version ?? 0;
	const original = post.edit?.original ?? 0;
	const version = last + 1;
	const quick =
		!byStaff &&
		last === original &&
		now.getTime() - new Date(post.createdAt).getTime() <= QUICK_EDIT_MS;
	return {
		at: now,
		by,
		byStaff,
		moderated: byStaff ? version : (post.edit?.moderated ?? null),
		original: quick ? version : original,
		version,
	};
}

/**
 * Drops the oldest versions over the limit. The post as it was first, the one
 * everybody sees as the original and the ones a moderator removed always stay.
 */
async function dropOldVersions({ _id, edit }: CommunityPostRecord) {
	if (!edit || edit.version < MAX_VERSIONS) {
		return;
	}
	const { PostRevision } = await import("@updatenight/db");
	await PostRevision.deleteMany({
		postId: _id.toString(),
		removedAt: null,
		version: { $lte: edit.version - MAX_VERSIONS, $nin: [0, edit.original] },
	});
}

/**
 * Changes a post and keeps the version it had. Two changes at the same moment
 * both go through, one after the other. "gone" when no post matches `where`,
 * "busy" when others kept changing it, "moderated" when the author wants to
 * change what a moderator wrote; nothing changed then.
 */
export async function savePostChange(
	input: PostChange
): Promise<PostChangeResult> {
	const { CommunityPost } = await import("@updatenight/db");
	const { attachments, ...words } = input.change;
	const emptied = attachments?.length === 0;
	for (let tries = 0; tries < MAX_TRIES; tries += 1) {
		const post = await CommunityPost.findOne(
			input.where
		).lean<CommunityPostRecord | null>();
		if (!post) {
			return { state: "gone" };
		}
		if (post.edit?.moderated && !input.byStaff) {
			return { state: "moderated" };
		}
		if (sameContent(post, input.change)) {
			return { changed: false, post, state: "saved" };
		}
		await keepVersion(post);
		const saved = await CommunityPost.findOneAndUpdate(
			{ ...input.where, ...atVersion(post) },
			{
				$set: {
					...words,
					...(attachments && !emptied && { attachments }),
					edit: nextEdit(post, input),
				},
				...(emptied && { $unset: { attachments: 1 } }),
			},
			{ new: true }
		).lean<CommunityPostRecord | null>();
		if (saved) {
			// The change is made; versions over the limit can go the next time.
			await dropOldVersions(saved).catch((error: unknown) => {
				console.error("[community] Old versions of a post stay:", error);
			});
			return { changed: true, post: saved, state: "saved" };
		}
	}
	return { state: "busy" };
}
