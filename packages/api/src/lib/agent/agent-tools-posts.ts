import {
	type AgentChange,
	COMMUNITY_POST_TYPES,
	type CommunityPostType,
} from "@updatenight/types";
import { z } from "zod";
import { publicProfileOf } from "../../routes/community-visibility.ts";
import {
	createCommunityPost,
	deleteOwnPost,
	editedPostContent,
	findOwnPost,
	listOwnPosts,
	type OwnPost,
	type PostContent,
	PostWriteError,
	replaceOwnPostContent,
} from "../community-posts.ts";
import { postInputSchema } from "../community-schemas.ts";
import { objectIdSchema } from "./agent-contract.ts";
import { AgentToolRefusal, clip, writeTool } from "./agent-tools.ts";

/**
 * The post tools of the agent: post an update, edit a post, delete a post.
 * They reach the member's own community posts only, through the shared
 * writes of lib/community-posts.ts, whose every query carries the author.
 */

const NO_PROFILE =
	"Set up your public builder profile at /portfolio before posting.";
const NOT_PUBLISHED =
	"That post is hidden or waiting for review, so it cannot be changed right now.";
// How many of the member's newest posts a "find" looks through.
const FIND_WINDOW = 50;
const SPACES = /\s+/;

const TYPE_LABELS: Record<CommunityPostType, string> = {
	launch: "Launch",
	"build-update": "Build update",
	discussion: "Discussion",
};

const postContentSchema = z.strictObject({
	body: z.string().min(1).max(2000),
	tags: z.array(z.string().max(32)).max(8),
	type: z.enum(COMMUNITY_POST_TYPES),
});

const postTarget = {
	postId: z
		.string()
		.max(24)
		.optional()
		.describe("The id of one of the member's own posts, when known."),
	find: z
		.string()
		.max(200)
		.optional()
		.describe(
			"Words from the post, to find it among the member's own posts. Leave both out for their latest post."
		),
};

const postTags = z
	.array(z.string().max(32))
	.max(8)
	.optional()
	.describe("Up to 8 short tags.");

function postWriteRefusal(error: unknown): never {
	if (error instanceof PostWriteError) {
		throw new AgentToolRefusal(
			error.reason === "no_profile" ? NO_PROFILE : error.message,
			error.reason === "too_many_writes"
		);
	}
	throw error;
}

function quote(body: string): string {
	return `"${clip(body.replace(/\s+/g, " ").trim(), 60)}"`;
}

function sameContent(left: PostContent, right: PostContent): boolean {
	return (
		left.body === right.body &&
		left.type === right.type &&
		left.tags.join("\n") === right.tags.join("\n")
	);
}

function contentChanges(before: PostContent, after: PostContent) {
	const changes: AgentChange[] = [];
	if (before.body !== after.body) {
		changes.push({ label: "Text", before: before.body, after: after.body });
	}
	if (before.type !== after.type) {
		changes.push({
			label: "Type",
			before: TYPE_LABELS[before.type],
			after: TYPE_LABELS[after.type],
		});
	}
	if (before.tags.join("\n") !== after.tags.join("\n")) {
		changes.push({
			label: "Tags",
			before: before.tags.join(", ") || "None",
			after: after.tags.join(", ") || "None",
		});
	}
	return changes;
}

/**
 * The member's own post the model means: by id, by words in it, or their
 * latest. Another member's post is never found, whatever id is passed.
 */
async function targetPost(
	userId: string,
	target: { find?: string; postId?: string }
): Promise<OwnPost> {
	if (target.postId) {
		const id = objectIdSchema.safeParse(target.postId);
		const post = id.success ? await findOwnPost(userId, id.data) : null;
		if (!post) {
			throw new AgentToolRefusal(
				"I can only change your own posts, and none of yours has that id."
			);
		}
		return post;
	}
	const posts = await listOwnPosts(userId, FIND_WINDOW);
	const words = (target.find ?? "").toLowerCase().split(SPACES).filter(Boolean);
	const post = posts.find((candidate) => {
		const body = candidate.body.toLowerCase();
		return words.every((word) => body.includes(word));
	});
	if (!post) {
		throw new AgentToolRefusal(
			posts.length
				? "None of your recent posts matches that. Tell me a few words from the post."
				: "You have no posts yet."
		);
	}
	return post;
}

/** Why an edit or its undo left the post alone; `changed` when it is open. */
async function leftAlone(
	userId: string,
	postId: string,
	changed: string
): Promise<AgentToolRefusal> {
	const post = await findOwnPost(userId, postId);
	return new AgentToolRefusal(post?.hidden ? NOT_PUBLISHED : changed);
}

export const postUpdateTool = writeTool({
	name: "postUpdate",
	kind: "create",
	description:
		"Post an update to the Update Night community feed as the signed-in member. The member approves it before it is posted.",
	inputSchema: z.strictObject({
		body: z.string().min(1).max(2000).describe("The text of the post."),
		type: z
			.enum(COMMUNITY_POST_TYPES)
			.optional()
			.describe("The kind of post. Defaults to build-update."),
		tags: postTags,
	}),
	argsSchema: postContentSchema,
	undoSchema: z.strictObject({ postId: objectIdSchema }),
	async prepare(userId, input) {
		if (!(await publicProfileOf(userId))) {
			throw new AgentToolRefusal(NO_PROFILE);
		}
		const post = postInputSchema.parse({
			body: input.body,
			tags: input.tags ?? [],
			type: input.type ?? "build-update",
		});
		const args = { body: post.body, tags: post.tags, type: post.type };
		const changes: AgentChange[] = [
			{ label: "Post", after: args.body },
			{ label: "Type", after: TYPE_LABELS[args.type] },
		];
		if (args.tags.length) {
			changes.push({ label: "Tags", after: args.tags.join(", ") });
		}
		return { args, changes, title: "Post an update", undo: true };
	},
	async apply(userId, args) {
		const created = await createCommunityPost(userId, args).catch(
			postWriteRefusal
		);
		return {
			entity: { kind: "community-post", id: created.id },
			sentence: `Posted an update: ${quote(args.body)}`,
			summary: "Posted your update.",
			undo: { postId: created.id },
		};
	},
	async undo(userId, payload) {
		if (!(await deleteOwnPost(userId, payload.postId))) {
			throw new AgentToolRefusal("That post is already gone.");
		}
		return "Removed the post.";
	},
});

const editArgsSchema = z.strictObject({
	postId: objectIdSchema,
	before: postContentSchema,
	after: postContentSchema,
});

export const editPostTool = writeTool({
	name: "editPost",
	kind: "update",
	description:
		"Edit the text, type or tags of one of the signed-in member's own community posts. Only fields that are given change.",
	inputSchema: z.strictObject({
		...postTarget,
		body: z.string().min(1).max(2000).optional().describe("The new text."),
		type: z.enum(COMMUNITY_POST_TYPES).optional().describe("The new type."),
		tags: postTags,
	}),
	argsSchema: editArgsSchema,
	undoSchema: editArgsSchema,
	async prepare(userId, input) {
		if (
			input.body === undefined &&
			input.type === undefined &&
			input.tags === undefined
		) {
			throw new AgentToolRefusal("Tell me what to change in the post.");
		}
		const post = await targetPost(userId, input);
		if (post.article) {
			throw new AgentToolRefusal(
				"That is an article. Open it and choose Edit article in its menu."
			);
		}
		if (post.hidden) {
			throw new AgentToolRefusal(NOT_PUBLISHED);
		}
		const before = { body: post.body, tags: post.tags, type: post.type };
		const after = editedPostContent(before, input);
		if (sameContent(before, after)) {
			throw new AgentToolRefusal("That post already reads like that.");
		}
		return {
			args: { postId: post.id, before, after },
			changes: contentChanges(before, after),
			title: "Edit your post",
			undo: true,
		};
	},
	async apply(userId, args) {
		const changed = await replaceOwnPostContent(
			userId,
			args.postId,
			args.before,
			args.after
		);
		if (!changed) {
			throw await leftAlone(
				userId,
				args.postId,
				"The post changed or is gone since I asked, so I left it alone."
			);
		}
		return {
			entity: { kind: "community-post", id: args.postId },
			sentence: `Edited a post: ${quote(args.after.body)}`,
			summary: "Edited your post.",
			undo: args,
		};
	},
	async undo(userId, payload) {
		const restored = await replaceOwnPostContent(
			userId,
			payload.postId,
			payload.after,
			payload.before
		);
		if (!restored) {
			throw await leftAlone(
				userId,
				payload.postId,
				"The post changed or is gone since, so I left it as it is."
			);
		}
		return "Restored the post as it was.";
	},
});

export const deletePostTool = writeTool({
	name: "deletePost",
	kind: "delete",
	description:
		"Delete one of the signed-in member's own community posts, with its photos and likes. Replies stay, under a mark that the post was deleted. This cannot be undone, and the member always approves it first.",
	inputSchema: z.strictObject(postTarget),
	argsSchema: z.strictObject({
		postId: objectIdSchema,
		body: z.string().max(2000),
	}),
	// A deleted post loses its words, photos and likes, so there is nothing
	// to restore it from and no undo payload is ever stored.
	undoSchema: z.never(),
	async prepare(userId, input) {
		const post = await targetPost(userId, input);
		return {
			args: { postId: post.id, body: post.body },
			changes: [{ label: "Post", before: post.body, after: "Deleted" }],
			title: "Delete your post",
			undo: false,
		};
	},
	async apply(userId, args) {
		if (!(await deleteOwnPost(userId, args.postId))) {
			throw new AgentToolRefusal("That post is already gone.");
		}
		return {
			entity: { kind: "community-post", id: args.postId },
			sentence: `Deleted a post: ${quote(args.body)}`,
			summary: "Deleted your post.",
			undo: null,
		};
	},
	undo() {
		return Promise.reject(
			new AgentToolRefusal("A deleted post cannot be restored.")
		);
	},
});
