import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import type { CommunityPostType } from "@updatenight/types";
import { LISTED, publicProfileOf } from "../routes/community-visibility.ts";
import { overWriteBudget } from "../routes/community-write-budget.ts";
import { type PostInput, postInputSchema } from "./community-schemas.ts";

/**
 * The writes of a member's own community posts, shared by the feed route
 * (`POST /community/feed`) and the agent tools. Every rule of a post lives
 * here once: the public profile, the listed project, the write budget and
 * the input schema. Edits and deletes only ever reach posts whose author is
 * the given user.
 */

export type PostWriteRefusal =
	| "no_profile"
	| "project_not_found"
	| "too_many_writes"
	| "not_found";

/** A post write the rules refuse. Nothing was written. */
export class PostWriteError extends Error {
	readonly reason: PostWriteRefusal;
	constructor(reason: PostWriteRefusal, message: string) {
		super(message);
		this.name = "PostWriteError";
		this.reason = reason;
	}
}

/** The fields of a post the member can change. */
export interface PostContent {
	body: string;
	tags: string[];
	type: CommunityPostType;
}

export type OwnPost = PostContent & { id: string };

const OWN_POST_FIELDS = { _id: 1, body: 1, tags: 1, type: 1 } as const;

function ownPost(
	post: Pick<CommunityPostRecord, "_id" | "body" | "tags" | "type">
): OwnPost {
	return {
		id: post._id.toString(),
		body: post.body,
		tags: [...post.tags],
		type: post.type,
	};
}

/** Creates a post by the user, as the feed composer does. */
export async function createCommunityPost(
	userId: string,
	input: PostInput
): Promise<{ id: string }> {
	const { CommunityPost, ShowcaseProject } = await import("@updatenight/db");
	const profile = await publicProfileOf(userId);
	if (!profile) {
		throw new PostWriteError(
			"no_profile",
			"Create a public profile before posting."
		);
	}
	if (input.projectId) {
		const project = await ShowcaseProject.findOne({
			_id: input.projectId,
			...LISTED,
		}).select("_id");
		if (!project) {
			throw new PostWriteError("project_not_found", "Project not found.");
		}
	}
	if (await overWriteBudget("post", userId)) {
		throw new PostWriteError("too_many_writes", "Too many requests");
	}
	const post = await CommunityPost.create({
		authorId: userId,
		authorHandle: profile.handle,
		authorName: profile.displayName,
		ownerPublic: profile.isPublic,
		body: input.body,
		projectId: input.projectId,
		tags: input.tags,
		type: input.type,
	});
	return { id: post._id.toString() };
}

/** One of the user's own posts, or null when it is not theirs or is gone. */
export async function findOwnPost(
	userId: string,
	postId: string
): Promise<OwnPost | null> {
	if (!isObjectId(postId)) {
		return null;
	}
	const { CommunityPost } = await import("@updatenight/db");
	const post = await CommunityPost.findOne(
		{ _id: postId, authorId: userId },
		OWN_POST_FIELDS
	).lean<Pick<CommunityPostRecord, "_id" | "body" | "tags" | "type"> | null>();
	return post ? ownPost(post) : null;
}

/** The user's own posts, newest first. */
export async function listOwnPosts(
	userId: string,
	limit: number
): Promise<OwnPost[]> {
	const { CommunityPost } = await import("@updatenight/db");
	const posts = await CommunityPost.find({ authorId: userId }, OWN_POST_FIELDS)
		.sort({ createdAt: -1, _id: -1 })
		.limit(limit)
		.lean<Pick<CommunityPostRecord, "_id" | "body" | "tags" | "type">[]>();
	return posts.map(ownPost);
}

/**
 * The checked content of an edit: the post schema's rules applied to the
 * post as it will read after the edit.
 */
export function editedPostContent(
	current: PostContent,
	patch: Partial<PostContent>
): PostContent {
	const next = postInputSchema.parse({
		body: patch.body ?? current.body,
		tags: patch.tags ?? current.tags,
		type: patch.type ?? current.type,
	});
	return { body: next.body, tags: next.tags, type: next.type };
}

/**
 * Sets the content of one of the user's posts, but only while it still reads
 * `expected`, so an edit or an undo never overwrites a change made since.
 * Returns false when the post is not theirs, is gone or has changed.
 */
export async function replaceOwnPostContent(
	userId: string,
	postId: string,
	expected: PostContent,
	next: PostContent
): Promise<boolean> {
	if (!isObjectId(postId)) {
		return false;
	}
	const { CommunityPost } = await import("@updatenight/db");
	const result = await CommunityPost.updateOne(
		{
			_id: postId,
			authorId: userId,
			body: expected.body,
			tags: expected.tags,
			type: expected.type,
		},
		{ $set: { body: next.body, tags: next.tags, type: next.type } }
	);
	return result.matchedCount === 1;
}

/** Deletes one of the user's posts. False when it is not theirs or gone. */
export async function deleteOwnPost(
	userId: string,
	postId: string
): Promise<boolean> {
	if (!isObjectId(postId)) {
		return false;
	}
	const { CommunityPost } = await import("@updatenight/db");
	const result = await CommunityPost.deleteOne({
		_id: postId,
		authorId: userId,
	});
	return result.deletedCount === 1;
}
