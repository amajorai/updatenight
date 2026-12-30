import type { CommunityPostRecord } from "@updatenight/db";
import { publicPost } from "../routes/community-public-shapes.ts";
import { LISTED } from "../routes/community-visibility.ts";
import { THREAD_STARTS } from "./community-threads.ts";
import { entryBrandsOf, withEntryBrandsFrom } from "./entry-brands.ts";
import { FEED_ENTRY_FIELDS } from "./entry-list-query.ts";
import { freshness, postPopularity } from "./for-you-scores.ts";
import { NEWS_LIST_FIELDS } from "./news-list.ts";
import { withOutlets } from "./news-outlets.ts";

/**
 * Trending: what is hot on Update Night right now, the same for everyone.
 * Tools on GitHub trending or Show HN (checked against YouTube by the daily
 * scrape) and tools people open most this week; news by how new it is and
 * how many stories cover the same tool; posts by their likes and replies.
 * Scores fade with time instead of cutting off. With fewer than
 * TRENDING_MIN_ITEMS ranked rows the answer says it is not ready, and the
 * web leaves the tab out instead of showing a short or empty list.
 */

type Row = Record<string, unknown> & { _id: unknown };
/** A row that may name its maker or outlet, so the brand helpers accept it. */
type Linked = Row & { brandId?: unknown };

const DAY_MS = 86_400_000;
/** How far back it looks for trending tools and news. */
const LOOKBACK_DAYS = 14;
/** Views count over the last week. */
const VIEW_DAYS = 7;
/** Most rows it ranks; pages read from these. */
export const TRENDING_ROWS = 120;
/** A ranked list is kept this long, then built again. */
const CACHE_MS = 5 * 60_000;
/** Fewest ranked rows for Trending to show at all; below it the tab is hidden. */
export const TRENDING_MIN_ITEMS = 5;

/** Whether this many ranked rows are enough to show the Trending tab. */
export function trendingReady(ranked: number): boolean {
	return ranked >= TRENDING_MIN_ITEMS;
}

/** 0 to 1 for a news story: new, covered by several stories, with a picture. */
export function newsScore(
	story: { coverage: number; hasImage: boolean; postedAt: unknown },
	now: Date
): number {
	return (
		0.55 * freshness(story.postedAt, now, 36) +
		0.3 * Math.min(1, Math.max(0, story.coverage - 1) / 3) +
		(story.hasImage ? 0.15 : 0)
	);
}

/**
 * 0 to 1 for a tool: seen on GitHub trending or Show HN lately (more with
 * more stars or points and YouTube videos), or opened a lot this week.
 */
export function toolScore(
	tool: {
		seenAt?: unknown;
		signal?: number;
		videos?: number;
		views?: number;
	},
	now: Date
): number {
	const signal = Math.min(1, Math.log10(1 + (tool.signal ?? 0)) / 4);
	const videos = Math.min(1, (tool.videos ?? 0) / 10);
	const trend = tool.seenAt
		? freshness(tool.seenAt, now, 96) * (0.4 + 0.35 * signal + 0.25 * videos)
		: 0;
	const viewed = Math.min(1, Math.log2(1 + (tool.views ?? 0)) / 6);
	return Math.max(trend, 0.8 * viewed) + 0.1 * Math.min(trend, viewed);
}

/** 0 to 1 for a post with likes or replies; 0 for one nobody answered. */
export function postScore(
	post: { createdAt: unknown; likes: number; replies: number },
	now: Date
): number {
	if (post.likes + post.replies === 0) {
		return 0;
	}
	return (
		0.6 * postPopularity(post.likes, post.replies) +
		0.4 * freshness(post.createdAt, now, 48)
	);
}

export interface Ranked<Payload> {
	key: string;
	payload: Payload;
	score: number;
	type: "entry" | "news" | "post";
}

/**
 * Best first, with no more than two rows of one kind in a row while another
 * kind is left, so tools, news and posts mix.
 */
export function arrangeTrending<Payload>(
	rows: Ranked<Payload>[],
	limit: number
): Ranked<Payload>[] {
	const left = rows
		.filter((row) => row.score > 0)
		.sort((a, b) => b.score - a.score);
	const out: Ranked<Payload>[] = [];
	while (left.length > 0 && out.length < limit) {
		const last = out.at(-1)?.type;
		const run = last !== undefined && out.at(-2)?.type === last;
		const at = run ? left.findIndex((row) => row.type !== last) : 0;
		out.push(...left.splice(at < 0 ? 0 : at, 1));
	}
	return out;
}

const SCHEME = /^https?:\/\//;
const WWW = /^www\./;
const QUERY = /[?#].*$/;
const GIT_ENDING = /\.git$/;
const TRAILING_SLASHES = /\/+$/;

/** `github.com/owner/repo` from a link, without scheme, www and trailing bits. */
export function linkKey(url: unknown): string | null {
	if (typeof url !== "string" || url.trim() === "") {
		return null;
	}
	const key = url
		.trim()
		.toLowerCase()
		.replace(SCHEME, "")
		.replace(WWW, "")
		.replace(QUERY, "")
		.replace(GIT_ENDING, "")
		.replace(TRAILING_SLASHES, "");
	return key || null;
}

interface ToolFacts {
	seenAt?: Date;
	signal?: number;
	videos?: number;
	views?: number;
}

/** Tools seen trending lately, as catalog entries, with what was seen. */
async function trendingTools(now: Date): Promise<Map<string, ToolFacts>> {
	const { Entry, TrendingCandidate } = await import("@updatenight/db");
	const candidates = (await TrendingCandidate.find({
		lastSeenAt: { $gte: new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS) },
		state: { $in: ["qualified", "known"] },
	})
		.sort({ lastSeenAt: -1 })
		.limit(150)
		.select("url lastSeenAt signal videosFound")
		.lean()) as Row[];
	const byLink = new Map<string, Row>();
	for (const candidate of candidates) {
		const key = linkKey(candidate.url);
		if (key && !byLink.has(key)) {
			byLink.set(key, candidate);
		}
	}
	const facts = new Map<string, ToolFacts>();
	if (byLink.size === 0) {
		return facts;
	}
	// Only the links of the catalog are read and matched here: asking MongoDB
	// to try a pattern per candidate on every entry took it far longer (#273).
	const entries = (await Entry.find({
		kind: { $ne: "component" },
		status: "published",
	})
		.select("repoUrl homepageUrl")
		.lean()) as Row[];
	for (const entry of entries) {
		const candidate =
			byLink.get(linkKey(entry.repoUrl) ?? "") ??
			byLink.get(linkKey(entry.homepageUrl) ?? "");
		if (candidate) {
			facts.set(String(entry._id), {
				seenAt: candidate.lastSeenAt as Date,
				signal: Number(candidate.signal) || 0,
				videos: Number(candidate.videosFound) || 0,
			});
		}
	}
	return facts;
}

/** The entries people opened most this week: one view per person or address. */
async function viewedTools(now: Date): Promise<Map<string, number>> {
	const { View } = await import("@updatenight/db");
	const rows = (await View.aggregate([
		{
			$match: {
				createdAt: { $gte: new Date(now.getTime() - VIEW_DAYS * DAY_MS) },
			},
		},
		{
			$group: {
				_id: {
					entry: "$entryId",
					who: { $ifNull: ["$userId", "$ipHash"] },
				},
			},
		},
		{ $group: { _id: "$_id.entry", views: { $sum: 1 } } },
		{ $sort: { views: -1 } },
		{ $limit: 80 },
	])) as { _id: unknown; views: number }[];
	return new Map(rows.map((row) => [String(row._id), row.views]));
}

async function toolRows(now: Date): Promise<Ranked<Row>[]> {
	const { Entry } = await import("@updatenight/db");
	const [trending, viewed] = await Promise.all([
		trendingTools(now),
		viewedTools(now),
	]);
	const facts = new Map(trending);
	for (const [id, views] of viewed) {
		facts.set(id, { ...facts.get(id), views });
	}
	if (facts.size === 0) {
		return [];
	}
	const entries = (await Entry.find({
		_id: { $in: [...facts.keys()] },
		kind: { $ne: "component" },
		status: "published",
	})
		.select(FEED_ENTRY_FIELDS)
		.lean()) as Linked[];
	const branded = withEntryBrandsFrom(entries, await entryBrandsOf(entries));
	return branded.map((entry) => ({
		key: `entry:${String(entry._id)}`,
		payload: entry as Row,
		score: toolScore(facts.get(String(entry._id)) ?? {}, now),
		type: "entry",
	}));
}

/** How many stories of the window name each tool. */
function coverageOf(stories: Row[]): Map<string, number> {
	const counts = new Map<string, number>();
	for (const story of stories) {
		for (const id of new Set(
			((story.relatedEntries as unknown[]) ?? []).map(String)
		)) {
			counts.set(id, (counts.get(id) ?? 0) + 1);
		}
	}
	return counts;
}

async function newsRows(now: Date): Promise<Ranked<Row>[]> {
	const { News } = await import("@updatenight/db");
	const stories = (await News.find({
		postedAt: { $gte: new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS) },
		status: "published",
	})
		.sort({ postedAt: -1 })
		.limit(300)
		.select(`${NEWS_LIST_FIELDS} brandId relatedEntries`)
		.lean()) as Row[];
	const counts = coverageOf(stories);
	const scored = stories.map((story) => ({
		coverage: Math.max(
			1,
			...((story.relatedEntries as unknown[]) ?? []).map(
				(id) => counts.get(String(id)) ?? 1
			)
		),
		story,
	}));
	const top = scored
		.map(({ coverage, story }) => ({
			score: newsScore(
				{ coverage, hasImage: Boolean(story.image), postedAt: story.postedAt },
				now
			),
			story,
		}))
		.sort((a, b) => b.score - a.score)
		.slice(0, TRENDING_ROWS);
	const outlined = await withOutlets(
		top.map(({ story }) => {
			const { relatedEntries: _related, ...rest } = story;
			return rest as Linked;
		})
	);
	return outlined.map((story, at) => ({
		key: `news:${String((story as Row)._id)}`,
		payload: story as Row,
		score: top[at]?.score ?? 0,
		type: "news",
	}));
}

async function postRows(now: Date): Promise<Ranked<Row>[]> {
	const { CommunityPost } = await import("@updatenight/db");
	const posts = await CommunityPost.find({
		...LISTED,
		...THREAD_STARTS,
		createdAt: { $gte: new Date(now.getTime() - LOOKBACK_DAYS * DAY_MS) },
	})
		.sort({ createdAt: -1 })
		.limit(300)
		.lean<CommunityPostRecord[]>();
	return posts.map((post) => ({
		key: `post:${post._id.toString()}`,
		payload: post as unknown as Row,
		score: postScore(
			{
				createdAt: post.createdAt,
				likes: post.likedBy.length,
				replies: post.replyCount ?? 0,
			},
			now
		),
		type: "post",
	}));
}

let cache: { at: number; rows: Ranked<Row>[] } | null = null;

/** The ranked rows, built at most once every few minutes. */
export async function trendingRows(now = new Date()): Promise<Ranked<Row>[]> {
	if (cache && now.getTime() - cache.at < CACHE_MS) {
		return cache.rows;
	}
	const [tools, news, posts] = await Promise.all([
		toolRows(now),
		newsRows(now),
		postRows(now),
	]);
	const rows = arrangeTrending([...tools, ...news, ...posts], TRENDING_ROWS);
	cache = { at: now.getTime(), rows };
	return rows;
}

/**
 * The rows without the posts that were hidden, deleted or made private since
 * the list was ranked: those go at once, not when it is ranked again.
 */
async function withoutGonePosts(rows: Ranked<Row>[]): Promise<Ranked<Row>[]> {
	const ids = rows
		.filter((row) => row.type === "post")
		.map((row) => String(row.payload._id));
	if (ids.length === 0) {
		return rows;
	}
	const { CommunityPost } = await import("@updatenight/db");
	const posts = await CommunityPost.find({
		...LISTED,
		...THREAD_STARTS,
		_id: { $in: ids },
	})
		.select("_id")
		.lean<Pick<CommunityPostRecord, "_id">[]>();
	const listed = new Set(posts.map((post) => post._id.toString()));
	return rows.filter(
		(row) => row.type !== "post" || listed.has(String(row.payload._id))
	);
}

export type TrendingItem =
	| { entry: Row; kind: "entry" }
	| { kind: "news"; story: Row }
	| { kind: "post"; post: ReturnType<typeof publicPost> };

/** One page of Trending, for a person or a visitor. */
export async function trendingPage(input: {
	/** Posts not to show this person. */
	hidden?: string[];
	limit: number;
	page: number;
	userId?: string;
}): Promise<{
	items: TrendingItem[];
	limit: number;
	more: boolean;
	page: number;
	/** How many rows rank now, for this person. */
	ranked: number;
	/** Whether there are enough to show the tab (see TRENDING_MIN_ITEMS). */
	ready: boolean;
}> {
	const hidden = new Set((input.hidden ?? []).map((id) => `post:${id}`));
	const rows = await withoutGonePosts(
		(await trendingRows()).filter((row) => !hidden.has(row.key))
	);
	const start = (input.page - 1) * input.limit;
	const items = rows
		.slice(start, start + input.limit)
		.map((row): TrendingItem => {
			if (row.type === "entry") {
				return { entry: row.payload, kind: "entry" };
			}
			if (row.type === "news") {
				return { kind: "news", story: row.payload };
			}
			return {
				kind: "post",
				post: publicPost(
					row.payload as unknown as CommunityPostRecord,
					input.userId
				),
			};
		});
	return {
		items,
		limit: input.limit,
		more: start + input.limit < rows.length,
		page: input.page,
		ranked: rows.length,
		ready: trendingReady(rows.length),
	};
}
