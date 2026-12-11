import type { CommunityPostRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import type { ReplyTargetType } from "@updatenight/types";
import { entryPagePath } from "@updatenight/types/entry-path";
import {
	type PostShapeFields,
	type PublicPost,
	publicPost,
	unavailablePost,
} from "../routes/community-public-shapes.ts";
import type { PageQuery } from "./paged-find.ts";
import { pageSkip } from "./paged-find.ts";
import { notReported, reportedPostIds } from "./reported-posts.ts";

/**
 * Threads: a post's own page (the posts above it, the post, its replies) and
 * the replies under a news story or a catalog entry. A reply is a post, so
 * every row here has the shape of a feed post.
 */

/** The most posts shown above a reply; a longer chain starts mid-way. */
export const MAX_ANCESTORS = 30;
/** The answers shown under each direct reply before "Show more". */
export const PREVIEW_REPLIES = 2;

/** Posts whose content anyone may read in a thread. */
export const OPEN_POST = { status: "published" } as const;

/** The posts that start threads, as the feeds list them. */
export const THREAD_STARTS = { type: { $ne: "reply" }, deletedAt: null };

type StoredPost = PostShapeFields &
	Pick<CommunityPostRecord, "authorId" | "ownerPublic" | "status">;

export type { PublicPost } from "../routes/community-public-shapes.ts";

export interface ThreadItem {
	kind?: string;
	path: string;
	publishedAt?: Date;
	source?: string;
	summary?: string;
	target: { itemId: string; itemType: ReplyTargetType };
	title: string;
}

export interface ThreadReply {
	moreReplies: number;
	post: PublicPost;
	preview: PublicPost[];
}

export interface RepliesPage {
	items: ThreadReply[];
	limit: number;
	page: number;
	total: number;
}

const WWW = /^www\./;

function hostOf(url: string | undefined): string | undefined {
	if (!url) {
		return;
	}
	try {
		return new URL(url).hostname.replace(WWW, "");
	} catch {
		return;
	}
}

/** The published news story or catalog entry a thread hangs from, or null. */
export async function threadItemOf(
	itemType: ReplyTargetType,
	itemId: string
): Promise<ThreadItem | null> {
	if (!isObjectId(itemId)) {
		return null;
	}
	const { Entry, News } = await import("@updatenight/db");
	const target = { itemId, itemType };
	if (itemType === "news") {
		const story = await News.findOne({ _id: itemId, status: "published" })
			.select("title summary sourceUrl sourceName postedAt")
			.lean<{
				postedAt?: Date;
				sourceName?: string;
				sourceUrl?: string;
				summary?: string;
				title: string;
			} | null>();
		if (!story) {
			return null;
		}
		return {
			path: `/news/${itemId}`,
			publishedAt: story.postedAt,
			source: story.sourceName || hostOf(story.sourceUrl),
			summary: story.summary,
			target,
			title: story.title,
		};
	}
	const entry = await Entry.findOne({ _id: itemId, status: "published" })
		.select("kind slug name tagline componentSlug componentLibrarySlug")
		.lean<{
			componentLibrarySlug?: string;
			componentSlug?: string;
			kind: string;
			name: string;
			slug: string;
			tagline?: string;
		} | null>();
	const path = entry && entryPagePath(entry);
	if (!(entry && path)) {
		return null;
	}
	return {
		kind: entry.kind,
		path,
		summary: entry.tagline || undefined,
		target,
		title: entry.name,
	};
}

/** The oldest answers to each reply, keyed by the reply's id. */
async function previewsOf(
	replies: StoredPost[],
	hiddenIds: string[]
): Promise<Map<string, StoredPost[]>> {
	const { CommunityPost } = await import("@updatenight/db");
	const answered = replies.filter((reply) => (reply.replyCount ?? 0) > 0);
	const lists = await Promise.all(
		answered.map((reply) =>
			CommunityPost.find({
				replyToId: reply._id.toString(),
				...OPEN_POST,
				...notReported(hiddenIds),
			})
				.sort({ createdAt: 1, _id: 1 })
				.limit(PREVIEW_REPLIES)
				.lean<StoredPost[]>()
		)
	);
	return new Map(
		answered.map((reply, index) => [reply._id.toString(), lists[index] ?? []])
	);
}

/**
 * One page of the direct replies matching `filter`, oldest first, each with
 * its first answers. A deleted reply stays in its place while it has answers.
 */
export async function repliesPage(
	filter: Record<string, unknown>,
	query: PageQuery,
	viewerId?: string
): Promise<RepliesPage> {
	const { CommunityPost } = await import("@updatenight/db");
	// A reply the viewer reported does not come back to them.
	const hiddenIds = await reportedPostIds(viewerId);
	const where = { ...filter, ...OPEN_POST, ...notReported(hiddenIds) };
	const [replies, total] = await Promise.all([
		CommunityPost.find(where)
			.sort({ createdAt: 1, _id: 1 })
			.skip(pageSkip(query))
			.limit(query.limit)
			.lean<StoredPost[]>(),
		CommunityPost.countDocuments(where),
	]);
	const previews = await previewsOf(replies, hiddenIds);
	return {
		items: replies.map((reply) => {
			const preview = previews.get(reply._id.toString()) ?? [];
			const shown = preview.filter((answer) => !answer.deletedAt).length;
			return {
				moreReplies: Math.max(0, (reply.replyCount ?? 0) - shown),
				post: publicPost(reply, viewerId),
				preview: preview.map((answer) => publicPost(answer, viewerId)),
			};
		}),
		limit: query.limit,
		page: query.page,
		total,
	};
}

/** The direct replies of a post. */
export function postRepliesFilter(postId: string) {
	return { replyToId: postId };
}

/** The direct replies of a news story or catalog entry. */
export function itemRepliesFilter(itemType: ReplyTargetType, itemId: string) {
	return {
		"target.itemType": itemType,
		"target.itemId": itemId,
		replyToId: null,
	};
}

/**
 * Whether the viewer may open the post's page. Replies are public where
 * their thread is; a post that starts a thread shows to everyone only while
 * its author's profile is public.
 */
function canOpen(post: StoredPost, viewerId?: string): boolean {
	if (post.status !== "published") {
		return false;
	}
	if (post.type === "reply") {
		return true;
	}
	return post.ownerPublic || post.authorId === viewerId;
}

/** The posts above `post`, the thread's first post first. */
async function ancestorsOf(
	post: StoredPost,
	viewerId?: string
): Promise<PublicPost[]> {
	const { CommunityPost } = await import("@updatenight/db");
	const chain: PublicPost[] = [];
	let nextId = post.replyToId ?? null;
	while (nextId && chain.length < MAX_ANCESTORS) {
		const parent = isObjectId(nextId)
			? await CommunityPost.findById(nextId).lean<StoredPost | null>()
			: null;
		if (!(parent && canOpen(parent, viewerId))) {
			chain.push(unavailablePost(nextId));
			break;
		}
		chain.push(publicPost(parent, viewerId));
		nextId = parent.replyToId ?? null;
	}
	return chain.reverse();
}

export interface PostThread {
	ancestors: PublicPost[];
	item: ThreadItem | null;
	post: PublicPost;
	replies: RepliesPage;
}

/**
 * The page of one post: the chain above it, the post and one page of its
 * direct replies. Null when the post is missing, hidden or not the viewer's
 * to see, or was deleted with no reply left under it.
 */
export async function loadPostThread(
	postId: string,
	query: PageQuery,
	viewerId?: string
): Promise<PostThread | null> {
	if (!isObjectId(postId)) {
		return null;
	}
	const { CommunityPost } = await import("@updatenight/db");
	const post = await CommunityPost.findById(postId).lean<StoredPost | null>();
	if (!(post && canOpen(post, viewerId))) {
		return null;
	}
	if (post.deletedAt && (post.replyCount ?? 0) === 0) {
		const answered = await CommunityPost.exists({ replyToId: postId });
		if (!answered) {
			return null;
		}
	}
	const [ancestors, item, replies] = await Promise.all([
		ancestorsOf(post, viewerId),
		post.target
			? threadItemOf(post.target.itemType, post.target.itemId)
			: Promise.resolve(null),
		repliesPage(postRepliesFilter(postId), query, viewerId),
	]);
	return { ancestors, item, post: publicPost(post, viewerId), replies };
}

export interface ProfileReply {
	item: ThreadItem | null;
	parent: PublicPost | null;
	reply: PublicPost;
}

/** The latest replies of a person, each with the post or item it answers. */
export async function profileReplies(
	authorId: string,
	limit: number,
	viewerId?: string
): Promise<ProfileReply[]> {
	const { CommunityPost } = await import("@updatenight/db");
	const replies = await CommunityPost.find({
		authorId,
		type: "reply",
		...OPEN_POST,
		deletedAt: null,
	})
		.sort({ createdAt: -1, _id: -1 })
		.limit(limit)
		.lean<StoredPost[]>();
	const parentIds = [
		...new Set(
			replies.flatMap((reply) =>
				reply.replyToId && isObjectId(reply.replyToId) ? [reply.replyToId] : []
			)
		),
	];
	const itemKeys = new Map<string, NonNullable<StoredPost["target"]>>();
	for (const reply of replies) {
		if (!reply.replyToId && reply.target) {
			itemKeys.set(
				`${reply.target.itemType}:${reply.target.itemId}`,
				reply.target
			);
		}
	}
	const [parents, items] = await Promise.all([
		parentIds.length > 0
			? CommunityPost.find({ _id: { $in: parentIds } }).lean<StoredPost[]>()
			: Promise.resolve([] as StoredPost[]),
		Promise.all(
			[...itemKeys.entries()].map(
				async ([key, target]) =>
					[key, await threadItemOf(target.itemType, target.itemId)] as const
			)
		),
	]);
	const parentById = new Map(
		parents.map((parent) => [parent._id.toString(), parent])
	);
	const itemByKey = new Map(items);
	return replies.map((reply) => {
		const parent = reply.replyToId ? parentById.get(reply.replyToId) : null;
		let parentShape: PublicPost | null = null;
		if (reply.replyToId) {
			parentShape =
				parent && canOpen(parent, viewerId)
					? publicPost(parent, viewerId)
					: unavailablePost(reply.replyToId);
		}
		const item =
			!reply.replyToId && reply.target
				? (itemByKey.get(`${reply.target.itemType}:${reply.target.itemId}`) ??
					null)
				: null;
		return { item, parent: parentShape, reply: publicPost(reply, viewerId) };
	});
}
