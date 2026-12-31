import type {
	BuilderPortfolioResult,
	CommunityPost,
	ItemRepliesResult,
	PageResult,
	PostThreadResult,
	QuickSearchResult,
	ReplyTargetType,
} from "@updatenight/types";
import type {
	AllowReactionsAnswer,
	PostReaction,
	PostReactionsAnswer,
	ReactionPeople,
	ReactionPeopleAnswer,
} from "@updatenight/types/reactions";

import { apiFetch, BASE, jsonOrThrow, type NewsOutlet } from "./api";

export type {
	BuilderPortfolioResult,
	CommunityPost,
	ItemRepliesResult,
	PostThreadResult,
	QuickSearchResult,
	ReplyTargetType,
	ThreadItem,
	ThreadRepliesPage,
	ThreadReply,
} from "@updatenight/types";

export type FeedSort = "recent" | "trending";

/** How many posts the feed asks for at a time, as the web home does. */
export const FEED_POSTS_PAGE = 20;
/** One news story after every this many posts, as the web home does. */
export const POSTS_PER_STORY = 2;
/** How many stories each feed page asks for. */
export const FEED_NEWS_PAGE = FEED_POSTS_PAGE / POSTS_PER_STORY;
/** How many direct replies a thread page asks for at a time. */
export const REPLIES_PAGE = 20;

export interface FeedStory {
	_id: string;
	title: string;
	summary: string;
	sourceUrl: string;
	sourceName?: string;
	postedAt: string;
	category?: string;
	image?: string;
	outlet?: NewsOutlet | null;
}

/** Likes and replies of a news story or entry, as the feed shows them. */
export interface ItemReaction {
	likeCount: number;
	liked: boolean;
	replyCount: number;
}

/** The key reactions are filed under: "news:<id>" or "entry:<id>". */
export function reactionKey(type: ReplyTargetType, id: string): string {
	return `${type}:${id}`;
}

export type FeedRow =
	| { kind: "post"; post: CommunityPost }
	| { kind: "news"; story: FeedStory };

/**
 * The home feed: posts in their order, one news story after every
 * POSTS_PER_STORY posts, and the stories left over as rows of their own.
 */
export function mixFeed(
	posts: readonly CommunityPost[],
	news: readonly FeedStory[],
): FeedRow[] {
	const rows: FeedRow[] = [];
	let next = 0;
	posts.forEach((post, index) => {
		rows.push({ kind: "post", post });
		const story = news[next];
		if ((index + 1) % POSTS_PER_STORY === 0 && story !== undefined) {
			rows.push({ kind: "news", story });
			next++;
		}
	});
	for (const story of news.slice(next)) {
		rows.push({ kind: "news", story });
	}
	return rows;
}

/** The key of a feed row, unique across posts and stories. */
export function feedRowKey(row: FeedRow): string {
	return row.kind === "post" ? `post:${row.post.id}` : `news:${row.story._id}`;
}

export interface FeedPage {
	hasMore: boolean;
	page: number;
	/** Likes and replies of the page's stories, by reactionKey. */
	reactions: Record<string, ItemReaction>;
	rows: FeedRow[];
}

/** Likes and replies of news stories and entries, by reactionKey. */
export async function getReactions(
	keys: readonly string[],
): Promise<Record<string, ItemReaction>> {
	if (keys.length === 0) {
		return {};
	}
	const url = new URL(`${BASE}/api/community/items/reactions`);
	url.searchParams.set("ids", keys.join(","));
	const body = await jsonOrThrow<{ items: Record<string, ItemReaction> }>(
		await apiFetch(url.toString()),
	);
	return body.items ?? {};
}

/** One page of the home feed: posts and news stories, mixed. */
export async function getFeedPage(
	sort: FeedSort,
	page: number,
): Promise<FeedPage> {
	const posts = new URL(`${BASE}/api/community/feed`);
	posts.searchParams.set("sort", sort);
	posts.searchParams.set("limit", String(FEED_POSTS_PAGE));
	posts.searchParams.set("page", String(page));
	const news = new URL(`${BASE}/api/news`);
	news.searchParams.set("limit", String(FEED_NEWS_PAGE));
	news.searchParams.set("page", String(page));
	const [postPage, newsPage] = await Promise.all([
		apiFetch(posts.toString()).then((res) =>
			jsonOrThrow<PageResult<CommunityPost>>(res),
		),
		apiFetch(news.toString())
			.then((res) => jsonOrThrow<PageResult<FeedStory>>(res))
			.catch(() => ({ items: [], limit: FEED_NEWS_PAGE, page, total: 0 })),
	]);
	const hasMore =
		page * FEED_POSTS_PAGE < postPage.total ||
		page * FEED_NEWS_PAGE < newsPage.total;
	const reactions = await getReactions(
		newsPage.items.map((story) => reactionKey("news", story._id)),
	).catch(() => ({}));
	return {
		hasMore,
		page,
		reactions,
		rows: mixFeed(postPage.items, newsPage.items),
	};
}

/** A post's own page: the posts above it, the post, its first replies. */
export async function getPostThread(
	postId: string,
	page = 1,
): Promise<PostThreadResult> {
	const url = `${BASE}/api/community/posts/${encodeURIComponent(postId)}?limit=${REPLIES_PAGE}&page=${page}`;
	return jsonOrThrow<PostThreadResult>(await apiFetch(url));
}

/** More direct replies of a post. */
export async function getPostReplies(postId: string, page: number) {
	const url = `${BASE}/api/community/posts/${encodeURIComponent(postId)}/replies?limit=${REPLIES_PAGE}&page=${page}`;
	return jsonOrThrow<PostThreadResult["replies"]>(await apiFetch(url));
}

/** The replies under a news story or a catalog entry, with the item. */
export async function getItemReplies(
	type: ReplyTargetType,
	id: string,
	page = 1,
): Promise<ItemRepliesResult> {
	const url = `${BASE}/api/community/items/${type}/${encodeURIComponent(id)}/replies?limit=${REPLIES_PAGE}&page=${page}`;
	return jsonOrThrow<ItemRepliesResult>(await apiFetch(url));
}

export type ReplyPlace =
	| { replyToId: string }
	| { target: { itemId: string; itemType: ReplyTargetType } };

/** Writes a reply to a post or to a news story or entry. */
export async function sendReply(
	place: ReplyPlace,
	body: string,
): Promise<{ id: string; post: CommunityPost }> {
	const res = await apiFetch(`${BASE}/api/community/feed`, {
		method: "POST",
		body: JSON.stringify({ ...place, body, tags: [], type: "reply" }),
	});
	return jsonOrThrow(res);
}

/** Likes a post, or takes the like back; sent twice it changes nothing. */
export async function setPostLike(
	postId: string,
	liked: boolean,
): Promise<{ liked: boolean; likeCount: number }> {
	const res = await apiFetch(
		`${BASE}/api/community/feed/${encodeURIComponent(postId)}/like`,
		{ method: "POST", body: JSON.stringify({ liked }) },
	);
	return jsonOrThrow(res);
}

/** Adds an emoji to a post, or takes it back; answers all its reactions. */
export async function setPostReaction(
	postId: string,
	emoji: string,
	on: boolean,
): Promise<PostReaction[]> {
	const res = await apiFetch(
		`${BASE}/api/community/feed/${encodeURIComponent(postId)}/reactions`,
		{ method: "POST", body: JSON.stringify({ emoji, on }) },
	);
	return (await jsonOrThrow<PostReactionsAnswer>(res)).reactions;
}

/** Who reacted to a post, by emoji. */
export async function getReactionPeople(
	postId: string,
): Promise<ReactionPeople[]> {
	const res = await apiFetch(
		`${BASE}/api/community/posts/${encodeURIComponent(postId)}/reactions`,
	);
	return (await jsonOrThrow<ReactionPeopleAnswer>(res)).reactions;
}

/** The author's switch: whether others can react to the post. */
export async function setAllowReactions(
	postId: string,
	allow: boolean,
): Promise<AllowReactionsAnswer> {
	const res = await apiFetch(
		`${BASE}/api/community/posts/${encodeURIComponent(postId)}/allow-reactions`,
		{ method: "PUT", body: JSON.stringify({ allow }) },
	);
	return jsonOrThrow(res);
}

/** Likes a news story or entry, or takes the like back, as setPostLike. */
export async function setItemLike(
	type: ReplyTargetType,
	id: string,
	liked: boolean,
): Promise<{ liked: boolean; likeCount: number }> {
	const res = await apiFetch(
		`${BASE}/api/community/items/${type}/${encodeURIComponent(id)}/like`,
		{ method: "POST", body: JSON.stringify({ liked }) },
	);
	return jsonOrThrow(res);
}

/** The signed-in person's builder profile: null until they make one. */
export async function getOwnProfile(): Promise<BuilderPortfolioResult> {
	return jsonOrThrow<BuilderPortfolioResult>(
		await apiFetch(`${BASE}/api/community/profile/self`),
	);
}

/** Posts, replies and people that match a few words. */
export async function quickSearch(q: string): Promise<QuickSearchResult> {
	const url = new URL(`${BASE}/api/community/quick-search`);
	url.searchParams.set("q", q);
	return jsonOrThrow<QuickSearchResult>(await apiFetch(url.toString()));
}
