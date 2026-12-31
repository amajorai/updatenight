import type { CommunityPostRecord } from "@updatenight/db";
import { isDuplicateKeyError } from "@updatenight/db/duplicate-key";
import { z } from "zod";
import {
	type PublicPost,
	publicPost,
} from "../routes/community-public-shapes.ts";
import { newPostInputSchema } from "./community-schemas.ts";
import { PostWriteError } from "./post-write-error.ts";
import { rootsWithReactions } from "./reaction-summary.ts";

/**
 * The key a composer makes for one sending. Sending the same key again
 * answers with the post it already made, so trying again after a lost answer
 * never makes a second post. Clients that send none post as before.
 */
export interface PostSending {
	postKey?: string;
}

/** What `POST /community/feed` takes: a new post or reply, with its key. */
export const sentPostInputSchema = newPostInputSchema.and(
	z.object({ postKey: z.uuid().optional() })
);

export interface CreatedPost {
	id: string;
	post: PublicPost;
	/** The same sending already made this post; nothing was written now. */
	repeated?: true;
}

/** The post that an earlier try of the same sending made, if any. */
async function postOfSending(
	userId: string,
	postKey: string
): Promise<CreatedPost | null> {
	const { CommunityPost } = await import("@updatenight/db");
	const post = await CommunityPost.findOne({
		authorId: userId,
		postKey,
	}).lean<CommunityPostRecord | null>();
	return post
		? {
				id: post._id.toString(),
				post: publicPost(post, userId, await rootsWithReactions([post])),
				repeated: true,
			}
		: null;
}

/** What a try runs into when another try of the same sending was first. */
function mayBeRepeated(error: unknown): boolean {
	return (
		isDuplicateKeyError(error) ||
		(error instanceof PostWriteError && error.reason === "photo_not_found")
	);
}

/**
 * Writes the post of one sending, or gives back the one that an earlier try
 * with the same key made. Without a key it always writes.
 */
export async function oncePerSending(
	userId: string,
	postKey: string | undefined,
	write: () => Promise<CreatedPost>
): Promise<CreatedPost> {
	if (!postKey) {
		return write();
	}
	const earlier = await postOfSending(userId, postKey);
	if (earlier) {
		return earlier;
	}
	try {
		return await write();
	} catch (error) {
		// Two tries at once: the other one has the post, or its photos.
		const first = mayBeRepeated(error)
			? await postOfSending(userId, postKey)
			: null;
		if (first) {
			return first;
		}
		throw error;
	}
}
