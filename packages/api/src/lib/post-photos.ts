import type { PostUploadRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import type { PostAttachment } from "@updatenight/types";
import type { AttachmentInput } from "./community-schemas.ts";
import type { CheckedImage } from "./image-upload/image-upload.ts";

/**
 * The photos of posts. A member uploads a photo first and gets an id; the
 * post then names it. Every write here names the uploader and the state the
 * upload has to be in, in one database step, so nobody can use a photo of
 * somebody else and two posts can never share one.
 */

/** An id for a post that is about to be saved, for its photos to point at. */
export async function newPostId(): Promise<string> {
	const { default: mongoose } = await import("mongoose");
	return new mongoose.Types.ObjectId().toString();
}

/** Remembers a stored photo and who sent it. */
export async function savePostUpload(
	userId: string,
	stored: { key: string; url: string },
	image: CheckedImage
): Promise<Pick<PostAttachment, "height" | "id" | "url" | "width">> {
	const { PostUpload } = await import("@updatenight/db");
	const { height, width } = image;
	const upload = await PostUpload.create({
		bytes: image.bytes.length,
		createdAt: new Date(),
		height,
		key: stored.key,
		url: stored.url,
		userId,
		width,
	});
	return { height, id: upload._id.toString(), url: stored.url, width };
}

/** The photos of a post once they are its own. */
export interface ClaimedPhotos {
	attachments: PostAttachment[];
	/** Frees the photos taken here again, when the post was not saved. */
	release: () => Promise<void>;
}

/**
 * Takes the named uploads for the post, in the order given. Null when one of
 * them is not the member's, was taken back or is on another post; then none
 * is taken. `held` are the photos the post shows already: they stay, with
 * the description given now. A photo an earlier edit took off this post can
 * come back to it.
 */
export async function claimPhotos(
	userId: string,
	postId: string,
	wanted: readonly AttachmentInput[],
	held: readonly PostAttachment[] = []
): Promise<ClaimedPhotos | null> {
	const { PostUpload } = await import("@updatenight/db");
	const taken: string[] = [];
	const release = async () => {
		if (taken.length > 0) {
			await PostUpload.updateMany(
				{ _id: { $in: taken }, postId, userId },
				{ $set: { postId: null } }
			);
		}
	};
	const attachments: PostAttachment[] = [];
	for (const { alt, id } of wanted) {
		const shown = held.find((photo) => photo.id === id);
		if (shown) {
			const { height, url, width } = shown;
			attachments.push({ alt, height, id, url, width });
			continue;
		}
		// The record as it was before: free, or this post's own from earlier.
		const before = await PostUpload.findOneAndUpdate(
			{ _id: id, postId: { $in: [null, postId] }, removedAt: null, userId },
			{ $set: { postId } }
		).lean<PostUploadRecord | null>();
		if (!before) {
			await release();
			return null;
		}
		if (!before.postId) {
			taken.push(id);
		}
		const { height, url, width } = before;
		attachments.push({ alt, height, id, url, width });
	}
	return { attachments, release };
}

/**
 * Takes back a photo that is on no post, so no post can use it. A photo a
 * saved draft holds stays usable. False when it is not the member's, is on a
 * post or is gone already.
 */
export async function takeBackUpload(
	userId: string,
	uploadId: string
): Promise<boolean> {
	if (!isObjectId(uploadId)) {
		return false;
	}
	const id = uploadId.toLowerCase();
	const { PostDraft, PostUpload } = await import("@updatenight/db");
	const free = { _id: id, postId: null, removedAt: null, userId };
	if (await PostDraft.exists({ photos: { $elemMatch: { id } }, userId })) {
		return Boolean(await PostUpload.exists(free));
	}
	const result = await PostUpload.updateOne(free, {
		$set: { removedAt: new Date() },
	});
	return result.matchedCount === 1;
}
