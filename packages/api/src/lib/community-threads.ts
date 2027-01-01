import { isObjectId } from "@updatenight/db/object-id";
import type {
	ReplyFilter,
	ReplySort,
	ReplyTargetType,
} from "@updatenight/types";
import { entryPagePath } from "@updatenight/types/entry-path";
import {
	type PublicPost,
	publicPost,
	unavailablePost,
} from "../routes/community-public-shapes.ts";
import {
	directReplies,
	groupsOf,
	NO_EMPTY_MARKS,
	OPEN_POST,
	type StoredPost,
} from "./community-reply-groups.ts";
import { heldForAuthor } from "./held-posts.ts";
import type { PageQuery } from "./paged-find.ts";
import { rootsWithReactions } from "./reaction-summary.ts";
import { shownReplies } from "./reply-filter.ts";
import { notReported, reportedPostIds } from "./reported-posts.ts";

/**
 * Threads: a post's own page (the posts above it, the post, its replies) and
 * the replies under a news story or a catalog entry. A reply is a post, so
 * every row here has the shape of a feed post.
 */

/** The most posts shown above a reply; a longer chain starts mid-way. */
export const MAX_ANCESTORS = 30;
/** The answers shown under each direct reply before "View more". */
export const PREVIEW_REPLIES = 2;

export { OPEN_POST } from "./community-reply-groups.ts";

/** The posts that start threads, as the feeds list them. */
export const THREAD_STARTS = { type: { $ne: "reply" }, deletedAt: null };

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
	/** When these were read, so the page knows which replies they include. */
	readAt: Date;
	show: ReplyFilter;
	sort: ReplySort;
	total: number;
}

/** One page of a thread's replies: which ones, and in what order. */
export type RepliesQuery = PageQuery & {
	show?: ReplyFilter;
	sort?: ReplySort;
};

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

/**
 * One page of the direct replies matching `filter`, Top (most liked) or
 * newest first, each with the first answers of its group: all of them, or
 * the ones the reader asked for (reply-filter.ts). A deleted reply stays in
 * its place while an answer under it shows.
 */
export async function repliesPage(
	filter: Record<string, unknown>,
	query: RepliesQuery,
	viewerId?: string
): Promise<RepliesPage> {
	const { CommunityPost } = await import("@updatenight/db");
	const readAt = new Date();
	const sort = query.sort ?? "top";
	// A reply the viewer reported does not come back to them.
	const hiddenIds = await reportedPostIds(viewerId);
	const shown = await shownReplies(filter, query.show ?? "all", {
		hiddenIds,
		viewerId,
	});
	const where = {
		...filter,
		...shown.where,
		...OPEN_POST,
		...NO_EMPTY_MARKS,
		...notReported(hiddenIds),
	};
	const [replies, total] = await Promise.all([
		directReplies(where, query, sort),
		CommunityPost.countDocuments(where),
	]);
	const groups = await groupsOf(
		replies
			.filter((reply) => (reply.replyCount ?? 0) > 0)
			.map((reply) => reply._id.toString()),
		hiddenIds
	);
	// The replies of one page can hang from one thread only.
	const roots = await rootsWithReactions(replies);
	return {
		items: replies.map((reply) => {
			const group = groups.get(reply._id.toString()) ?? [];
			const preview = group.slice(0, PREVIEW_REPLIES);
			return {
				moreReplies: group.length - preview.length,
				post: publicPost(reply, viewerId, roots),
				preview: preview.map((answer) => publicPost(answer, viewerId, roots)),
			};
		}),
		limit: query.limit,
		page: query.page,
		readAt,
		show: shown.show,
		sort,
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
export function canOpen(post: StoredPost, viewerId?: string): boolean {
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
	// A post the viewer reported keeps its place, without its words.
	const reported = new Set(await reportedPostIds(viewerId));
	const roots = await rootsWithReactions([post]);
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
		chain.push(
			reported.has(nextId)
				? unavailablePost(nextId)
				: publicPost(parent, viewerId, roots)
		);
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
 * to see, or was deleted and no reply under it shows. The author of a post
 * that waits for review gets it, marked as held.
 */
export async function loadPostThread(
	postId: string,
	query: RepliesQuery,
	viewerId?: string
): Promise<PostThread | null> {
	if (!isObjectId(postId)) {
		return null;
	}
	const { CommunityPost } = await import("@updatenight/db");
	const stored = await CommunityPost.findById(postId).lean<StoredPost | null>();
	if (!stored) {
		return null;
	}
	const post = canOpen(stored, viewerId)
		? stored
		: await heldForAuthor(stored, viewerId);
	if (!post) {
		return null;
	}
	if (post.deletedAt && (post.replyCount ?? 0) <= 0) {
		return null;
	}
	const [ancestors, item, replies, roots] = await Promise.all([
		ancestorsOf(post, viewerId),
		post.target
			? threadItemOf(post.target.itemType, post.target.itemId)
			: Promise.resolve(null),
		repliesPage(postRepliesFilter(postId), query, viewerId),
		rootsWithReactions([post]),
	]);
	return {
		ancestors,
		item,
		post: publicPost(post, viewerId, roots),
		replies,
	};
}

export interface ProfileReply {
	item: ThreadItem | null;
	parent: PublicPost | null;
	reply: PublicPost;
}

/**
 * The latest replies of a person, each with the post or item it answers.
 * `hiddenIds` are the posts and replies the viewer reported.
 */
export async function profileReplies(
	authorId: string,
	limit: number,
	viewerId?: string,
	hiddenIds: string[] = []
): Promise<ProfileReply[]> {
	const { CommunityPost } = await import("@updatenight/db");
	const replies = await CommunityPost.find({
		authorId,
		type: "reply",
		...OPEN_POST,
		...notReported(hiddenIds),
		deletedAt: null,
	})
		.sort({ createdAt: -1, _id: -1 })
		.limit(limit)
		.lean<StoredPost[]>();
	return underWhatTheyAnswer(replies, viewerId, hiddenIds);
}

/**
 * Replies as a person's page lists them, each with what it answers. A post
 * the viewer reported (`hiddenIds`) keeps its place, without its words.
 */
export async function underWhatTheyAnswer(
	replies: StoredPost[],
	viewerId?: string,
	hiddenIds: string[] = []
): Promise<ProfileReply[]> {
	const { CommunityPost } = await import("@updatenight/db");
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
	const [parents, items, roots] = await Promise.all([
		parentIds.length > 0
			? CommunityPost.find({ _id: { $in: parentIds } }).lean<StoredPost[]>()
			: Promise.resolve([] as StoredPost[]),
		Promise.all(
			[...itemKeys.entries()].map(
				async ([key, target]) =>
					[key, await threadItemOf(target.itemType, target.itemId)] as const
			)
		),
		rootsWithReactions(replies),
	]);
	const parentById = new Map(
		parents.map((parent) => [parent._id.toString(), parent])
	);
	const itemByKey = new Map(items);
	const hidden = new Set(hiddenIds);
	return replies.map((reply) => {
		const parent = reply.replyToId ? parentById.get(reply.replyToId) : null;
		let parentShape: PublicPost | null = null;
		if (reply.replyToId) {
			parentShape =
				parent && canOpen(parent, viewerId) && !hidden.has(reply.replyToId)
					? publicPost(parent, viewerId, roots)
					: unavailablePost(reply.replyToId);
		}
		const item =
			!reply.replyToId && reply.target
				? (itemByKey.get(`${reply.target.itemType}:${reply.target.itemId}`) ??
					null)
				: null;
		return {
			item,
			parent: parentShape,
			reply: publicPost(reply, viewerId, roots),
		};
	});
}
