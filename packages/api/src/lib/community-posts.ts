import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import type {
	ArticleCard,
	CommunityPostType,
	ReplyTargetType,
} from "@updatenight/types";
import { publicPost } from "../routes/community-public-shapes.ts";
import { LISTED, publicProfileOf } from "../routes/community-visibility.ts";
import { overWriteBudget } from "../routes/community-write-budget.ts";
import { alertAboutPost, alertsWait } from "./alerts/waiting-alerts.ts";
import { isPrivateTo } from "./community-reply-groups.ts";
import {
	type NewPostInput,
	type PostInput,
	postInputSchema,
} from "./community-schemas.ts";
import { THREAD_STARTS, threadItemOf } from "./community-threads.ts";
import { markDeletedPhotos, settlePostPhotos } from "./hidden-photos.ts";
import {
	atVersion,
	keepVersion,
	savePostChange,
	type VersionedPost,
} from "./post-history/post-revisions.ts";
import { claimPhotos, newPostId } from "./post-photos.ts";
import {
	type CreatedPost,
	oncePerSending,
	type PostSending,
} from "./post-sending.ts";
import { PHOTO_NOT_FOUND, PostWriteError } from "./post-write-error.ts";
import { rootsWithReactions } from "./reaction-summary.ts";
import { plainPostText } from "./social-links/text.ts";
import { countUpTheThread } from "./thread-counts.ts";

export { PHOTO_NOT_FOUND, PostWriteError } from "./post-write-error.ts";

/**
 * The writes of a member's own community posts, shared by the feed route
 * (`POST /community/feed`) and the agent tools. Every rule of a post lives
 * here once: the public profile, the listed project, the write budget and
 * the input schema. Edits and deletes only ever reach posts whose author is
 * the given user. A reply is a post too; the own-post edits reach only
 * posts that start a thread, while a delete reaches replies as well.
 */

/** The fields of a post the member can change. */
export interface PostContent {
	body: string;
	tags: string[];
	type: CommunityPostType;
}

/**
 * `article` marks the post of an article, which is edited on its own page;
 * `hidden` one that moderators hid or that waits for review.
 */
export type OwnPost = PostContent & {
	article?: true;
	hidden?: true;
	id: string;
};

const OWN_POST_FIELDS = {
	_id: 1,
	article: 1,
	body: 1,
	status: 1,
	tags: 1,
	type: 1,
} as const;

type OwnPostFields = Pick<
	CommunityPostRecord,
	"_id" | "article" | "body" | "status" | "tags" | "type"
>;

function ownPost(post: OwnPostFields): OwnPost {
	return {
		...(post.article ? { article: true as const } : {}),
		...(post.status === "published" ? {} : { hidden: true as const }),
		id: post._id.toString(),
		body: post.body,
		tags: [...post.tags],
		// Own-post reads keep to thread starts, which never have type "reply".
		type: post.type as CommunityPostType,
	};
}

/** What a new post answers, read from the post or item it names. */
interface ReplyPlace {
	/** Who wrote the post answered; null under a news story or entry. */
	parentAuthorId: string | null;
	parentId: string | null;
	rootId: string | null;
	target: { itemId: string; itemType: ReplyTargetType } | null;
}

/**
 * Where a reply goes: under the post it answers, in that post's thread, or
 * straight under a news story or catalog entry. Throws when the post or
 * item is gone or not the user's to see. Deleted posts take no new replies.
 */
async function replyPlaceOf(
	userId: string,
	input: Pick<Partial<NewPostInput>, "replyToId" | "target">
): Promise<ReplyPlace | null> {
	if (input.target) {
		const { itemId, itemType } = input.target;
		if (!(await threadItemOf(itemType, itemId))) {
			throw new PostWriteError("not_found", "Not found.");
		}
		return {
			parentAuthorId: null,
			parentId: null,
			rootId: null,
			target: { itemId, itemType },
		};
	}
	if (!input.replyToId) {
		return null;
	}
	const { CommunityPost } = await import("@updatenight/db");
	const parent = await CommunityPost.findOne({
		_id: input.replyToId,
		status: "published",
		deletedAt: null,
	})
		.select("_id authorId ownerPublic rootId target type")
		.lean<Pick<
			CommunityPostRecord,
			"_id" | "authorId" | "ownerPublic" | "rootId" | "target" | "type"
		> | null>();
	if (!parent || isPrivateTo(parent, userId)) {
		throw new PostWriteError("not_found", "Post not found.");
	}
	const parentId = parent._id.toString();
	const target = parent.target
		? { itemId: parent.target.itemId, itemType: parent.target.itemType }
		: null;
	// A thread under an item has the item, not a post, at its root.
	return {
		parentAuthorId: parent.authorId,
		parentId,
		rootId: target ? null : (parent.rootId ?? parentId),
		target,
	};
}

/** The article a new post stands for (lib/articles.ts). */
export interface PostedArticle {
	card: Pick<ArticleCard, "cover" | "excerpt" | "readingMinutes" | "title">;
	/** The post takes the id of the article. */
	id: string;
	/**
	 * Writes the text of the article. It runs once every rule of a post has
	 * passed, right before the post, so the feed never shows a card without
	 * its article.
	 */
	store: () => Promise<void>;
}

/** What a new post is made of, with the key of its sending, if it has one. */
type PostToCreate = (PostInput | NewPostInput) & PostSending;

/**
 * Creates a post by the user, as the feed composer does, or a reply when
 * the input names a post or an item to answer. With `article` the post is
 * the feed's card of that article. An input with a `postKey` makes one post,
 * however often it is sent: later tries get the first post back.
 */
export async function createCommunityPost(
	userId: string,
	input: PostToCreate,
	article?: PostedArticle
): Promise<CreatedPost> {
	return await oncePerSending(userId, input.postKey, () =>
		writeCommunityPost(userId, input, article)
	);
}

/** Claims the photos a new post names, for the id the post will have. */
async function photosOfNewPost(userId: string, input: PostToCreate) {
	const wanted = ("attachments" in input && input.attachments) || [];
	if (wanted.length === 0) {
		return;
	}
	const postId = await newPostId();
	const photos = await claimPhotos(userId, postId, wanted);
	if (!photos) {
		throw new PostWriteError("photo_not_found", PHOTO_NOT_FOUND);
	}
	return { ...photos, postId };
}

async function writeCommunityPost(
	userId: string,
	input: PostToCreate,
	article?: PostedArticle
): Promise<CreatedPost> {
	const { CommunityPost, ShowcaseProject } = await import("@updatenight/db");
	const profile = await publicProfileOf(userId);
	if (!profile) {
		throw new PostWriteError(
			"no_profile",
			"Create a public profile before posting."
		);
	}
	const place = await replyPlaceOf(userId, input as Partial<NewPostInput>);
	if (input.projectId && !place) {
		const project = await ShowcaseProject.findOne({
			_id: input.projectId,
			...LISTED,
		}).select("_id");
		if (!project) {
			throw new PostWriteError("project_not_found", "Project not found.");
		}
	}
	// Replies spend the reply budget, posts the post budget.
	if (await overWriteBudget(place ? "comment" : "post", userId)) {
		throw new PostWriteError("too_many_writes", "Too many requests");
	}
	const photos = await photosOfNewPost(userId, input);
	const { allowReactions } = input as Partial<NewPostInput>;
	await article?.store();
	const wait = alertsWait();
	const write = CommunityPost.create({
		...wait,
		...(input.postKey && { postKey: input.postKey }),
		...(article ? { _id: article.id, article: article.card } : {}),
		...(photos && { _id: photos.postId, attachments: photos.attachments }),
		authorId: userId,
		authorHandle: profile.handle,
		authorName: profile.displayName,
		ownerPublic: profile.isPublic,
		body: input.body,
		tags: input.tags,
		...(place
			? {
					replyToId: place.parentId,
					rootId: place.rootId,
					target: place.target,
					type: "reply",
				}
			: {
					...(allowReactions !== undefined && { allowReactions }),
					projectId: input.projectId,
					type: input.type ?? "discussion",
				}),
	});
	const post = await write.catch(async (error: unknown) => {
		// No post, so its photos are free for the next try.
		await photos?.release();
		throw error;
	});
	if (place?.parentId && !(await isOpenPost(place.parentId))) {
		// The post above was deleted while this reply was written.
		await CommunityPost.deleteOne({ _id: post._id });
		await photos?.release();
		await removeEmptyMarks(place.parentId);
		throw new PostWriteError("not_found", "Post not found.");
	}
	await countUpTheThread(place?.parentId, 1);
	const saved = post.toObject() as CommunityPostRecord;
	const id = saved._id.toString();
	if (!wait.alertsWaitSince) {
		// The alerts go out after the answer; they never fail the post.
		alertAboutPost(
			{
				actorId: userId,
				actorName: profile.displayName,
				postId: id,
				// A mail or a phone shows words, not the marks of the composer.
				text: plainPostText(input.body),
			},
			place
		);
	}
	const roots = await rootsWithReactions([saved]);
	return { id, post: publicPost(saved, userId, roots) };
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
		{ _id: postId, authorId: userId, ...THREAD_STARTS },
		OWN_POST_FIELDS
	).lean<OwnPostFields | null>();
	return post ? ownPost(post) : null;
}

/** The user's own posts, newest first. */
export async function listOwnPosts(
	userId: string,
	limit: number
): Promise<OwnPost[]> {
	const { CommunityPost } = await import("@updatenight/db");
	const posts = await CommunityPost.find(
		{ authorId: userId, ...THREAD_STARTS },
		OWN_POST_FIELDS
	)
		.sort({ createdAt: -1, _id: -1 })
		.limit(limit)
		.lean<OwnPostFields[]>();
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
 * As in editOwnPost, an article or a post that is not published stays as it
 * is. Returns false when nothing was changed.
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
	const result = await savePostChange({
		by: userId,
		byStaff: false,
		change: { body: next.body, tags: next.tags, type: next.type },
		where: {
			_id: postId,
			authorId: userId,
			...THREAD_STARTS,
			article: null,
			status: "published",
			body: expected.body,
			tags: expected.tags,
			type: expected.type,
		},
	});
	return result.state === "saved";
}

type ThreadLinks = Pick<CommunityPostRecord, "_id" | "deletedAt" | "replyToId">;

/** True while the post is there and its author has not deleted it. */
async function isOpenPost(postId: string): Promise<boolean> {
	const { CommunityPost } = await import("@updatenight/db");
	return Boolean(await CommunityPost.exists({ _id: postId, deletedAt: null }));
}

/**
 * Removes a deleted post that has no replies left, then the one above it, and
 * so on up.
 */
async function removeEmptyMarks(postId: string | null | undefined) {
	const { CommunityPost } = await import("@updatenight/db");
	let nextId = postId ?? null;
	while (nextId && isObjectId(nextId)) {
		const parent = await CommunityPost.findById(nextId)
			.select("_id deletedAt replyToId")
			.lean<ThreadLinks | null>();
		if (!parent?.deletedAt) {
			return;
		}
		if (await CommunityPost.exists({ replyToId: nextId })) {
			return;
		}
		await CommunityPost.deleteOne({ _id: nextId });
		nextId = parent.replyToId ?? null;
	}
}

/** Deletes the text of the user's article and any draft of changes to it. */
async function deleteArticleText(userId: string, articleId: string) {
	const { Article, ArticleDraft } = await import("@updatenight/db");
	await Promise.all([
		Article.deleteOne({ _id: articleId, authorId: userId }),
		ArticleDraft.deleteOne({ articleId, userId }),
	]);
}

/** How often a delete starts again when an edit lands in between. */
const MAX_DELETE_TRIES = 5;

/**
 * Puts the "deleted" mark on the user's post and takes its content away. The
 * last version of a post that was ever changed joins its history first, which
 * only moderators can still read. Null when the post is not theirs or is gone.
 */
async function markDeleted(userId: string, postId: string) {
	const { CommunityPost } = await import("@updatenight/db");
	const own = { _id: postId, authorId: userId, deletedAt: null };
	for (let tries = 0; tries < MAX_DELETE_TRIES; tries += 1) {
		const found = await CommunityPost.findOne(own)
			.select(
				"_id article attachments authorHandle authorId authorName body createdAt edit tags type"
			)
			.lean<(VersionedPost & Pick<CommunityPostRecord, "article">) | null>();
		if (!found) {
			return null;
		}
		if (found.article) {
			// The text first: when the rest fails, the post is still there to
			// delete again.
			await deleteArticleText(userId, postId);
		}
		if (found.edit) {
			await keepVersion(found);
		}
		const hadPhotos = await markDeletedPhotos(userId, found);
		// The mark comes before the counts. Of two deletes at once only one sets
		// it, so the reply leaves the counts once, and a reply written at this
		// moment finds the mark and takes itself back.
		const post = await CommunityPost.findOneAndUpdate(
			{ ...own, ...atVersion(found) },
			{
				$set: { body: "", deletedAt: new Date(), likedBy: [], tags: [] },
				$unset: {
					allowReactions: 1,
					article: 1,
					attachments: 1,
					postKey: 1,
					projectId: 1,
					reactionAlerts: 1,
					reactions: 1,
				},
			}
		)
			.select("_id article replyToId status")
			.lean<Pick<
				CommunityPostRecord,
				"_id" | "article" | "replyToId" | "status"
			> | null>();
		if (post) {
			return { ...post, hadPhotos };
		}
	}
	throw new Error("The post kept changing while it was deleted.");
}

/**
 * Deletes one of the user's posts or replies. A post that replies hang from
 * stays as a "deleted" mark, so the thread keeps its shape; any other post is
 * removed. The post of an article takes the article with it. Its photos go
 * with it and stop being public (hidden-photos.ts). False when the post is
 * not theirs or is gone.
 */
export async function deleteOwnPost(
	userId: string,
	postId: string
): Promise<boolean> {
	if (!isObjectId(postId)) {
		return false;
	}
	const { CommunityPost } = await import("@updatenight/db");
	const post = await markDeleted(userId, postId);
	if (!post) {
		return false;
	}
	if (post.hadPhotos) {
		await settlePostPhotos(userId, postId);
	}
	// A hidden reply was already taken off its parent's count. The counts go
	// first: the posts above stay while this row hangs from them.
	if (post.status === "published") {
		await countUpTheThread(post.replyToId, -1);
	}
	if (!(await CommunityPost.exists({ replyToId: postId }))) {
		await CommunityPost.deleteOne({ _id: postId });
	}
	await removeEmptyMarks(post.replyToId);
	if (post.article) {
		// Changes published at this moment may have stored the text again.
		await deleteArticleText(userId, postId);
	}
	return true;
}
