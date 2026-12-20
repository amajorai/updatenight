import { entryPagePath } from "@updatenight/types/entry-path";
import { z } from "zod";
import { LISTED } from "../../routes/community-visibility.ts";
import { connectedDb } from "../connected-db.ts";
import { runKeywordSearch, TEXT_SCORE } from "../keyword-search.ts";
import { fetchPreview } from "../preview.ts";
import { containsPattern, quickExcerpt } from "../quick-search.ts";
import { notReported, reportedPostIds } from "../reported-posts.ts";
import { pageText } from "../tool-request-review.ts";

/**
 * More read tools of the agent, on the site's own public data: the news,
 * the members' public posts, one catalog entry, a side by side of a few
 * entries, and the text of a web page. None of them writes. Posts the member
 * reported stay out, like in the feeds.
 */

export const NEWS_RESULTS = 6;
export const POST_RESULTS = 6;
export const COMPARE_MAX = 4;
const DESCRIPTION_MAX = 1200;
const COMPARE_DESCRIPTION_MAX = 400;
const SUMMARY_MAX = 240;
const LINK_TEXT_MAX = 4000;
const TAGS_MAX = 8;

const slugSchema = z
	.string()
	.min(1)
	.max(120)
	.regex(/^[a-z0-9][a-z0-9-]*$/, "A slug in lower case, like vector-atlas.");

export const searchNewsInput = z.strictObject({
	query: z
		.string()
		.max(200)
		.optional()
		.describe("Words to look for. Leave out for the latest news."),
});

export const searchPostsInput = z.strictObject({
	query: z.string().min(2).max(200).describe("Words in the post."),
});

export const openEntryInput = z.strictObject({
	slug: slugSchema.describe("The slug of the entry, from its path."),
});

export const compareToolsInput = z.strictObject({
	slugs: z
		.array(slugSchema)
		.min(2)
		.max(COMPARE_MAX)
		.describe("The slugs of two to four entries."),
});

export const readLinkInput = z.strictObject({
	url: z.string().url().max(2048).describe("A public http or https address."),
});

export interface NewsItem {
	path: string;
	postedAt: string | null;
	source: string;
	summary: string;
	title: string;
}

export interface PostItem {
	author: string;
	createdAt: string;
	excerpt: string;
	path: string;
}

export interface EntryDetail {
	categories: string[];
	description: string;
	docsUrl: string | null;
	homepageUrl: string | null;
	kind: string;
	name: string;
	path: string | null;
	pricing: string;
	pricingNotes: string | null;
	repoUrl: string | null;
	slug: string;
	stars: number | null;
	tagline: string;
	tags: string[];
}

interface NewsRow {
	_id: unknown;
	postedAt?: Date | string | null;
	sourceName?: string;
	summary?: string;
	title?: string;
}

const NEWS_FIELDS = {
	_id: 1,
	postedAt: 1,
	sourceName: 1,
	summary: 1,
	title: 1,
} as const;

function isoDate(value: Date | string | null | undefined): string | null {
	if (!value) {
		return null;
	}
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function newsItem(row: NewsRow): NewsItem {
	return {
		path: `/news/${String(row._id)}`,
		postedAt: isoDate(row.postedAt),
		source: row.sourceName ?? "",
		summary: quickExcerpt(row.summary ?? "", SUMMARY_MAX),
		title: row.title ?? "",
	};
}

/** Published news matching the words, best first; the latest without words. */
export async function searchNews(input: {
	query?: string;
}): Promise<NewsItem[]> {
	const { News } = await connectedDb();
	const base = { status: "published" };
	const query = input.query?.trim() ?? "";
	if (!query) {
		const latest = (await News.find(base, NEWS_FIELDS)
			.sort({ postedAt: -1 })
			.limit(NEWS_RESULTS)
			.lean()) as NewsRow[];
		return latest.map(newsItem);
	}
	const { items } = await runKeywordSearch<NewsRow>(query, {
		byText: async (textSearch) =>
			(await News.find(
				{ ...base, $text: { $search: textSearch } },
				{ ...NEWS_FIELDS, score: TEXT_SCORE }
			)
				.sort({ score: TEXT_SCORE, postedAt: -1 })
				.limit(NEWS_RESULTS)
				.lean()) as NewsRow[],
		byPrefix: async (prefixPattern) =>
			(await News.find(
				{ ...base, title: { $regex: prefixPattern, $options: "i" } },
				NEWS_FIELDS
			)
				.sort({ postedAt: -1 })
				.limit(NEWS_RESULTS)
				.lean()) as NewsRow[],
	});
	return items.map(newsItem);
}

interface PostRow {
	_id: unknown;
	authorHandle?: string;
	authorName?: string;
	body?: string | null;
	createdAt?: Date | string;
}

const POST_FIELDS = {
	_id: 1,
	authorHandle: 1,
	authorName: 1,
	body: 1,
	createdAt: 1,
} as const;

export function postItem(row: PostRow): PostItem {
	const handle = row.authorHandle ? ` (@${row.authorHandle})` : "";
	return {
		author: `${row.authorName ?? ""}${handle}`.trim(),
		createdAt: isoDate(row.createdAt) ?? "",
		excerpt: quickExcerpt(row.body ?? "", SUMMARY_MAX),
		path: `/posts/${String(row._id)}`,
	};
}

/** Listed posts (not replies) whose words match, best first. */
export async function searchPosts(
	userId: string,
	input: { query: string }
): Promise<PostItem[]> {
	const { CommunityPost } = await connectedDb();
	const where = {
		...LISTED,
		deletedAt: null,
		type: { $ne: "reply" },
		...notReported(await reportedPostIds(userId)),
	};
	const { items } = await runKeywordSearch<PostRow>(input.query, {
		byText: async (textSearch) =>
			(await CommunityPost.find(
				{
					...where,
					body: { $nin: [null, ""] },
					$text: { $search: textSearch },
				},
				{ ...POST_FIELDS, score: TEXT_SCORE }
			)
				.sort({ score: TEXT_SCORE, _id: 1 })
				.limit(POST_RESULTS)
				.lean()) as PostRow[],
		byPrefix: async (prefixPattern) =>
			(await CommunityPost.find(
				{
					...where,
					body: { $regex: containsPattern(prefixPattern), $options: "i" },
				},
				POST_FIELDS
			)
				.sort({ createdAt: -1, _id: -1 })
				.limit(POST_RESULTS)
				.lean()) as PostRow[],
	});
	return items.map(postItem);
}

interface EntryRow {
	categories?: string[];
	componentLibrarySlug?: string;
	componentSlug?: string;
	description?: string;
	docsUrl?: string;
	github?: { stars?: number | null } | null;
	homepageUrl?: string;
	kind?: string;
	name?: string;
	pricing?: string;
	pricingNotes?: string;
	repoUrl?: string;
	slug?: string;
	tagline?: string;
	tags?: string[];
}

const ENTRY_DETAIL_FIELDS = {
	_id: 0,
	categories: 1,
	componentLibrarySlug: 1,
	componentSlug: 1,
	description: 1,
	docsUrl: 1,
	"github.stars": 1,
	homepageUrl: 1,
	kind: 1,
	name: 1,
	pricing: 1,
	pricingNotes: 1,
	repoUrl: 1,
	slug: 1,
	tagline: 1,
	tags: 1,
} as const;

export function entryDetail(
	row: EntryRow,
	descriptionMax = DESCRIPTION_MAX
): EntryDetail {
	const kind = row.kind ?? "";
	const slug = row.slug ?? "";
	const stars = row.github?.stars;
	return {
		categories: row.categories ?? [],
		description: quickExcerpt(row.description ?? "", descriptionMax),
		docsUrl: row.docsUrl || null,
		homepageUrl: row.homepageUrl || null,
		kind,
		name: row.name ?? "",
		path: entryPagePath({
			componentLibrarySlug: row.componentLibrarySlug,
			componentSlug: row.componentSlug,
			kind,
			slug,
		}),
		pricing: row.pricing ?? "unknown",
		pricingNotes: row.pricingNotes || null,
		repoUrl: row.repoUrl || null,
		slug,
		stars: typeof stars === "number" ? stars : null,
		tagline: row.tagline ?? "",
		tags: (row.tags ?? []).slice(0, TAGS_MAX),
	};
}

/** One published entry by its slug, or null when there is none. */
export async function openEntry(input: {
	slug: string;
}): Promise<EntryDetail | null> {
	const { Entry } = await connectedDb();
	const row = (await Entry.findOne(
		{ status: "published", slug: input.slug },
		ENTRY_DETAIL_FIELDS
	)
		.sort({ kind: 1 })
		.lean()) as EntryRow | null;
	return row ? entryDetail(row) : null;
}

/** A few published entries side by side, in the order asked, and the missing. */
export async function compareTools(input: {
	slugs: string[];
}): Promise<{ entries: EntryDetail[]; missing: string[] }> {
	const slugs = [...new Set(input.slugs)];
	const { Entry } = await connectedDb();
	const rows = (await Entry.find(
		{ status: "published", slug: { $in: slugs } },
		ENTRY_DETAIL_FIELDS
	)
		.sort({ kind: 1 })
		.lean()) as EntryRow[];
	const bySlug = new Map<string, EntryRow>();
	for (const row of rows) {
		if (row.slug && !bySlug.has(row.slug)) {
			bySlug.set(row.slug, row);
		}
	}
	const entries: EntryDetail[] = [];
	const missing: string[] = [];
	for (const slug of slugs) {
		const row = bySlug.get(slug);
		if (row) {
			entries.push(entryDetail(row, COMPARE_DESCRIPTION_MAX));
		} else {
			missing.push(slug);
		}
	}
	return { entries, missing };
}

const TITLE = /<title[^>]*>([\s\S]*?)<\/title>/i;

/** The title and readable text of a fetched page. */
export function linkContent(
	url: string,
	body: string
): { text: string; title: string; url: string } {
	const title = pageText(TITLE.exec(body)?.[1] ?? "").slice(0, 200);
	return { text: pageText(body).slice(0, LINK_TEXT_MAX), title, url };
}

export const LINK_UNREADABLE =
	"I could not read that page. It may be private, too slow, too large or not a web page.";

/**
 * The text of a public web page. Only public addresses are fetched, with a
 * size and time limit (the link preview's fetch).
 */
export async function readLink(input: {
	url: string;
}): Promise<{ text: string; title: string; url: string } | { error: string }> {
	try {
		const body = await fetchPreview(input.url, {
			accept: ["text/html", "text/plain", "application/xhtml+xml"],
		});
		return linkContent(input.url, body);
	} catch {
		return { error: LINK_UNREADABLE };
	}
}
