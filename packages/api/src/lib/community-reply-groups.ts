import type { CommunityPostRecord } from "@updatenight/db";
import type { ReplySort } from "@updatenight/types";
import {
	type PostShapeFields,
	type PublicPost,
	publicPost,
} from "../routes/community-public-shapes.ts";
import type { PageQuery } from "./paged-find.ts";
import { pageSkip } from "./paged-find.ts";
import { rootsWithReactions } from "./reaction-summary.ts";
import { notReported, reportedPostIds } from "./reported-posts.ts";

/**
 * The order of a thread's replies and the groups of answers under each:
 * Top or newest for the direct replies, oldest first inside a group, and
 * the one reply a feed row shows under its post.
 */

/** Posts whose content anyone may read in a thread. */
export const OPEN_POST = { status: "published" } as const;

/**
 * Leaves out the mark of a deleted post under which no reply shows, such as
 * one whose only replies are hidden. It comes back with them.
 */
export const NO_EMPTY_MARKS = {
	$or: [{ deletedAt: null }, { replyCount: { $gt: 0 } }],
};

/** How deep a group of answers is followed under its reply. */
export const MAX_GROUP_DEPTH = 30;
/** The most answers read for one request, across all its groups. */
export const MAX_GROUP_ANSWERS = 2000;

/**
 * Whether the post starts a thread its author keeps to themselves: their
 * profile is private and the viewer is somebody else. Replies are public
 * where their thread is.
 */
export function isPrivateTo(
	post: Pick<CommunityPostRecord, "authorId" | "ownerPublic" | "type">,
	viewerId?: string
): boolean {
	return (
		post.type !== "reply" &&
		post.ownerPublic === false &&
		post.authorId !== viewerId
	);
}

export type StoredPost = PostShapeFields &
	Pick<CommunityPostRecord, "authorId" | "ownerPublic" | "status">;

function timeOf(post: StoredPost): number {
	return new Date(post.createdAt).getTime();
}

/** Oldest first; posts written in the same moment by id. */
function oldestFirst(a: StoredPost, b: StoredPost): number {
	const id = a._id.toString().localeCompare(b._id.toString());
	return timeOf(a) - timeOf(b) || id;
}

/**
 * The answers of one group as a thread shows them: oldest first, so a
 * conversation reads top to bottom. A deleted answer keeps its place only
 * while something under it still shows. An answer is always newer than what
 * it answers, so one pass from the newest end finds them.
 */
export function shownAnswers(answers: StoredPost[]): StoredPost[] {
	const ordered = [...answers].sort(oldestFirst);
	const needed = new Set<string>();
	const kept: StoredPost[] = [];
	for (const answer of ordered.reverse()) {
		if (answer.deletedAt && !needed.has(answer._id.toString())) {
			continue;
		}
		kept.push(answer);
		if (answer.replyToId) {
			needed.add(answer.replyToId);
		}
	}
	return kept.reverse();
}

/**
 * Every answer under each reply, at any depth, keyed by the reply's id:
 * the reply's group. Read one level at a time, so a page costs one query
 * per level of the deepest group, not one per answer.
 */
export async function groupsOf(
	replyIds: string[],
	hiddenIds: string[]
): Promise<Map<string, StoredPost[]>> {
	const groups = new Map(replyIds.map((id) => [id, [] as StoredPost[]]));
	if (replyIds.length === 0) {
		return groups;
	}
	const { CommunityPost } = await import("@updatenight/db");
	const groupOf = new Map(replyIds.map((id) => [id, id]));
	let frontier = replyIds;
	let read = 0;
	for (
		let depth = 0;
		depth < MAX_GROUP_DEPTH && frontier.length > 0 && read < MAX_GROUP_ANSWERS;
		depth += 1
	) {
		const found = await CommunityPost.find({
			replyToId: { $in: frontier },
			...OPEN_POST,
			...notReported(hiddenIds),
		})
			.sort({ createdAt: 1, _id: 1 })
			.limit(MAX_GROUP_ANSWERS - read)
			.lean<StoredPost[]>();
		read += found.length;
		const next: string[] = [];
		for (const answer of found) {
			const group = groupOf.get(answer.replyToId ?? "");
			if (!group) {
				continue;
			}
			const id = answer._id.toString();
			groupOf.set(id, group);
			groups.get(group)?.push(answer);
			next.push(id);
		}
		frontier = next;
	}
	for (const [id, answers] of groups) {
		groups.set(id, shownAnswers(answers));
	}
	return groups;
}

/** Each post's like count, for the Top order. */
const LIKE_TOTAL = {
	$addFields: { likeTotal: { $size: { $ifNull: ["$likedBy", []] } } },
};

/** Top: most liked, then most answered, then the oldest. */
const TOP_ORDER = {
	$sort: { likeTotal: -1, replyCount: -1, createdAt: 1, _id: 1 },
} as const;

/** One page of the direct replies matching `where`, in `sort` order. */
export async function directReplies(
	where: Record<string, unknown>,
	query: PageQuery,
	sort: ReplySort
): Promise<StoredPost[]> {
	const { CommunityPost } = await import("@updatenight/db");
	if (sort === "newest") {
		return await CommunityPost.find(where)
			.sort({ createdAt: -1, _id: -1 })
			.skip(pageSkip(query))
			.limit(query.limit)
			.lean<StoredPost[]>();
	}
	return await CommunityPost.aggregate<StoredPost>([
		{ $match: where },
		LIKE_TOTAL,
		TOP_ORDER,
		{ $skip: pageSkip(query) },
		{ $limit: query.limit },
	]);
}

export interface AnswersPage {
	items: PublicPost[];
	limit: number;
	offset: number;
	total: number;
}

/**
 * More of the answers under one reply, at any depth, oldest first: what
 * "View more replies" opens in place.
 */
export async function answersPage(
	replyId: string,
	query: { limit: number; offset: number },
	viewerId?: string
): Promise<AnswersPage> {
	const hiddenIds = await reportedPostIds(viewerId);
	const group = (await groupsOf([replyId], hiddenIds)).get(replyId) ?? [];
	const answers = group.slice(query.offset, query.offset + query.limit);
	const roots = await rootsWithReactions(answers);
	return {
		items: answers.map((answer) => publicPost(answer, viewerId, roots)),
		limit: query.limit,
		offset: query.offset,
		total: group.length,
	};
}

/**
 * The reply each feed post shows under it: most liked, then most answered,
 * else the first. Keyed by the post's id; posts with no reply are left out.
 */
export async function topRepliesOf(
	posts: Pick<StoredPost, "_id" | "replyCount">[],
	hiddenIds: string[],
	viewerId?: string
): Promise<Map<string, PublicPost>> {
	const answered = posts
		.filter((post) => (post.replyCount ?? 0) > 0)
		.map((post) => post._id.toString());
	if (answered.length === 0) {
		return new Map();
	}
	const { CommunityPost } = await import("@updatenight/db");
	const tops = await Promise.all(
		answered.map((postId) =>
			CommunityPost.aggregate<StoredPost>([
				{
					$match: {
						replyToId: postId,
						...OPEN_POST,
						deletedAt: null,
						...notReported(hiddenIds),
					},
				},
				LIKE_TOTAL,
				TOP_ORDER,
				{ $limit: 1 },
			])
		)
	);
	const out = new Map<string, PublicPost>();
	answered.forEach((postId, index) => {
		const top = tops[index]?.[0];
		if (top) {
			out.set(postId, publicPost(top, viewerId));
		}
	});
	return out;
}
