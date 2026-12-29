import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import {
	type PublicPost,
	publicPost,
} from "../routes/community-public-shapes.ts";
import { overWriteBudget } from "../routes/community-write-budget.ts";
import { PHOTO_NOT_FOUND, PostWriteError } from "./community-posts.ts";
import type { PostEditInput } from "./community-schemas.ts";
import { claimPhotos } from "./post-photos.ts";

const gone = () => new PostWriteError("not_found", "Post not found.");

/**
 * Changes the words, tags and photos of one of the member's own posts or
 * replies. What the input leaves out stays as it is: without `attachments`
 * the photos are not touched, and an empty list takes them all off. Throws a
 * PostWriteError when the post is not theirs, is gone or is hidden, or when
 * a new photo can not be used; nothing changes then.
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
	const emptied = photos?.attachments.length === 0;
	const saved = await CommunityPost.findOneAndUpdate(
		own,
		{
			$set: {
				body: input.body,
				...(input.tags && { tags: input.tags }),
				...(photos && !emptied && { attachments: photos.attachments }),
			},
			...(emptied && { $unset: { attachments: 1 } }),
		},
		{ new: true }
	).lean<CommunityPostRecord | null>();
	if (!saved) {
		await photos?.release();
		throw gone();
	}
	return publicPost(saved, userId);
}
