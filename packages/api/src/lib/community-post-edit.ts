import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import {
	type PublicPost,
	publicPost,
} from "../routes/community-public-shapes.ts";
import { overWriteBudget } from "../routes/community-write-budget.ts";
import { PHOTO_NOT_FOUND, PostWriteError } from "./community-posts.ts";
import type { PostEditInput } from "./community-schemas.ts";
import { markPostPhotos, settlePostPhotos } from "./hidden-photos.ts";
import {
	POST_BUSY,
	POST_MODERATED,
	savePostChange,
} from "./post-history/post-revisions.ts";
import { claimPhotos } from "./post-photos.ts";
import { rootsWithReactions } from "./reaction-summary.ts";

const gone = () => new PostWriteError("not_found", "Post not found.");

/**
 * Changes the words, tags and photos of one of the member's own posts or
 * replies. What the input leaves out stays as it is: without `attachments`
 * the photos are not touched, and an empty list takes them all off. Throws a
 * PostWriteError when the post is not theirs, is gone or is hidden, or when
 * a new photo can not be used; nothing changes then. The version before the
 * edit stays in the history of the post, but the photos it takes out stop
 * being public (hidden-photos.ts).
 */
export async function editOwnPost(
	userId: string,
	postId: string,
	input: PostEditInput
): Promise<PublicPost> {
	if (!isObjectId(postId)) {
		throw gone();
	}
	const { CommunityPost } = await import("@updatenight/db");
	const own = {
		_id: postId,
		// An article is changed on its own page.
		article: null,
		authorId: userId,
		deletedAt: null,
		status: "published",
	};
	const current = await CommunityPost.findOne(own)
		.select("_id attachments")
		.lean<Pick<CommunityPostRecord, "_id" | "attachments"> | null>();
	if (!current) {
		throw gone();
	}
	if (await overWriteBudget("edit", userId)) {
		throw new PostWriteError("too_many_writes", "Too many requests");
	}
	const photos = input.attachments
		? await claimPhotos(
				userId,
				current._id.toString(),
				input.attachments,
				current.attachments ?? []
			)
		: undefined;
	if (photos === null) {
		throw new PostWriteError("photo_not_found", PHOTO_NOT_FOUND);
	}
	if (photos) {
		const kept = photos.attachments.map(({ id }) => id);
		await markPostPhotos(userId, current._id.toString(), kept);
	}
	const result = await savePostChange({
		by: userId,
		byStaff: false,
		change: {
			body: input.body,
			...(input.tags && { tags: input.tags }),
			...(photos && { attachments: photos.attachments }),
		},
		where: own,
	}).catch(async (error: unknown) => {
		// The post is as it was, so the new photos are free for the next try.
		await photos?.release();
		throw error;
	});
	if (result.state === "saved") {
		if (photos) {
			await settlePostPhotos(userId, current._id.toString());
		}
		const roots = await rootsWithReactions([result.post]);
		return publicPost(result.post, userId, roots);
	}
	await photos?.release();
	if (result.state === "gone") {
		throw gone();
	}
	throw new PostWriteError(
		"conflict",
		result.state === "busy" ? POST_BUSY : POST_MODERATED
	);
}
