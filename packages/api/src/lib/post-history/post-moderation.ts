import type { CommunityPostRecord, PostRevisionRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import type { PostEditInput } from "../community-schemas.ts";
import { type PostChangeResult, savePostChange } from "./post-revisions.ts";

/**
 * What moderators do to a post and its history. Each one is written to the
 * moderation log: who did it, when, and to which version. The words stay in
 * the history, not in the log.
 */

type ModerationAction =
	| "post.edit"
	| "post.version_remove"
	| "post.version_restore";

async function log(
	actorId: string,
	action: ModerationAction,
	{ postId, type, version }: { postId: string; type: string; version: number }
) {
	const { AuditLog } = await import("@updatenight/db");
	// The same names the log of the reports uses.
	const targetType = type === "reply" ? "reply" : "post";
	await AuditLog.create({
		action,
		actorId,
		meta: { postId, version },
		targetId: `${targetType}:${postId}`,
	});
}

/**
 * Changes the words of somebody's post or reply. The version before it stays,
 * for moderators only.
 */
export async function moderatePost(
	staffId: string,
	postId: string,
	{ body, tags }: Pick<PostEditInput, "body" | "tags">
): Promise<PostChangeResult> {
	if (!isObjectId(postId)) {
		return { state: "gone" };
	}
	const result = await savePostChange({
		by: staffId,
		byStaff: true,
		change: { body, ...(tags && { tags }) },
		// An article is changed on its own page.
		where: { _id: postId, article: null, deletedAt: null },
	});
	if (result.state === "saved" && result.changed) {
		const { _id, edit, type } = result.post;
		await log(staffId, "post.edit", {
			postId: _id.toString(),
			type,
			version: edit?.version ?? 0,
		});
	}
	return result;
}

/**
 * Takes an earlier version out of the public history, or puts it back. False
 * for the version the post shows now, and for one that is not there.
 */
export async function setVersionRemoved(
	staffId: string,
	target: { postId: string; version: number },
	removed: boolean
): Promise<boolean> {
	if (!isObjectId(target.postId)) {
		return false;
	}
	const { CommunityPost, PostRevision } = await import("@updatenight/db");
	const postId = target.postId.toLowerCase();
	const post = await CommunityPost.findById(postId)
		.select("_id deletedAt edit")
		.lean<Pick<CommunityPostRecord, "deletedAt" | "edit"> | null>();
	const shown =
		post && !post.deletedAt && target.version >= (post.edit?.version ?? 0);
	if (shown) {
		return false;
	}
	const row = await PostRevision.findOneAndUpdate(
		{ postId, version: target.version },
		{
			$set: removed
				? { removedAt: new Date(), removedBy: staffId }
				: { removedAt: null, removedBy: null },
		}
	)
		.select("_id type")
		.lean<Pick<PostRevisionRecord, "type"> | null>();
	if (!row) {
		return false;
	}
	await log(staffId, removed ? "post.version_remove" : "post.version_restore", {
		postId,
		type: row.type,
		version: target.version,
	});
	return true;
}
