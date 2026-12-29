import { entryPagePath } from "@updatenight/types/entry-path";
import { LISTED } from "../../routes/community-visibility.ts";
import { THREAD_STARTS } from "../community-threads.ts";
import { connectedDb } from "../connected-db.ts";
import { quickExcerpt } from "../quick-search.ts";
import { notReported, reportedPostIds } from "../reported-posts.ts";
import { readSharedStack } from "../shared-stacks.ts";
import { entryDetail, newsItem, postItem } from "./agent-site-tools.ts";

/**
 * The record a page shows, for the chat: read with the rule of the page's
 * own route, so a draft, a hidden post or a private profile answers null as
 * if it did not exist. A reader's own work stays readable to them.
 */

/** How many rows a list on a page gives the model. */
export const LIST_ITEMS = 12;
export const REPLIES = 8;
const REPLY_MAX = 280;
const BODY_MAX = 2000;
const TEXT_MAX = 1200;

/** Who asks: from the session, never from the request body. */
export interface PageReader {
	id: string;
	role?: string | null;
}

export type PageRow = Record<string, unknown>;

export const text = (value: unknown, max = TEXT_MAX): string =>
	typeof value === "string" ? quickExcerpt(value, max) : "";

/** The newest visible replies under a post, a story or an entry. */
async function visibleReplies(
	reader: PageReader,
	under: Record<string, unknown>
): Promise<{ author: string; text: string }[]> {
	const { CommunityPost } = await connectedDb();
	const rows = (await CommunityPost.find(
		{
			...under,
			...LISTED,
			deletedAt: null,
			type: "reply",
			...notReported(await reportedPostIds(reader.id)),
		},
		{ _id: 1, authorHandle: 1, authorName: 1, body: 1 }
	)
		.sort({ createdAt: -1, _id: -1 })
		.limit(REPLIES)
		.lean()) as PageRow[];
	return rows.map((row) => ({
		author: postItem(row as { _id: unknown }).author,
		text: text(row.body, REPLY_MAX),
	}));
}

export async function entryContent(
	reader: PageReader,
	filter: Record<string, unknown>
): Promise<PageRow | null> {
	const { Entry } = await connectedDb();
	const row = (await Entry.findOne({
		...filter,
		status: "published",
	}).lean()) as PageRow | null;
	if (!row) {
		return null;
	}
	return {
		...entryDetail(row as Parameters<typeof entryDetail>[0]),
		replies: await visibleReplies(reader, {
			"target.itemId": String(row._id),
			"target.itemType": "entry",
		}),
	};
}

export async function newsContent(
	reader: PageReader,
	id: string
): Promise<PageRow | null> {
	const { News } = await connectedDb();
	const row = (await News.findOne(
		{ _id: id, status: "published" },
		{
			_id: 1,
			category: 1,
			impact: 1,
			keyTakeaways: 1,
			postedAt: 1,
			sourceName: 1,
			sourceUrl: 1,
			summary: 1,
			title: 1,
			topics: 1,
			whyItMatters: 1,
		}
	).lean()) as PageRow | null;
	if (!row) {
		return null;
	}
	return {
		...newsItem(row as { _id: unknown }),
		category: row.category ?? null,
		impact: text(row.impact),
		keyTakeaways: Array.isArray(row.keyTakeaways)
			? row.keyTakeaways.slice(0, 6).map((line) => text(line, REPLY_MAX))
			: [],
		sourceUrl: row.sourceUrl ?? null,
		summary: text(row.summary, BODY_MAX),
		topics: Array.isArray(row.topics) ? row.topics.slice(0, 8) : [],
		whyItMatters: text(row.whyItMatters),
		replies: await visibleReplies(reader, {
			"target.itemId": id,
			"target.itemType": "news",
		}),
	};
}

export async function postContent(
	reader: PageReader,
	id: string
): Promise<PageRow | null> {
	const { CommunityPost } = await connectedDb();
	const row = (await CommunityPost.findOne(
		{
			_id: id,
			deletedAt: null,
			$or: [LISTED, { authorId: reader.id, status: "published" }],
		},
		{
			_id: 1,
			authorHandle: 1,
			authorName: 1,
			body: 1,
			createdAt: 1,
			replyCount: 1,
			tags: 1,
		}
	).lean()) as PageRow | null;
	if (!row) {
		return null;
	}
	const { author, createdAt, path } = postItem(row as { _id: unknown });
	return {
		author,
		body: text(row.body, BODY_MAX),
		createdAt,
		path,
		replyCount: row.replyCount ?? 0,
		tags: Array.isArray(row.tags) ? row.tags.slice(0, 8) : [],
		replies: await visibleReplies(reader, { replyToId: id }),
	};
}

export async function profileContent(
	reader: PageReader,
	handle: string
): Promise<PageRow | null> {
	const { BuilderProfile, CommunityPost } = await connectedDb();
	const row = (await BuilderProfile.findOne(
		{ handle, $or: [{ isPublic: true }, { userId: reader.id }] },
		{
			_id: 0,
			accountType: 1,
			bio: 1,
			displayName: 1,
			handle: 1,
			headline: 1,
			location: 1,
			openToWork: 1,
			skills: 1,
			userId: 1,
			websiteUrl: 1,
		}
	).lean()) as PageRow | null;
	if (!row) {
		return null;
	}
	const { userId, ...profile } = row;
	const posts = (await CommunityPost.find(
		{ authorId: userId, ...LISTED, ...THREAD_STARTS },
		{ _id: 1, body: 1, createdAt: 1 }
	)
		.sort({ createdAt: -1 })
		.limit(5)
		.lean()) as PageRow[];
	return {
		...profile,
		isReader: userId === reader.id,
		items: posts.map((post) => ({
			path: `/posts/${String(post._id)}`,
			text: text(post.body, REPLY_MAX),
		})),
	};
}

export async function projectContent(
	reader: PageReader,
	id: string
): Promise<PageRow | null> {
	const { ShowcaseProject } = await connectedDb();
	const row = (await ShowcaseProject.findOne(
		{
			_id: id,
			$or: [LISTED, { ownerId: reader.id, status: "published" }],
		},
		{
			_id: 0,
			category: 1,
			demoUrl: 1,
			description: 1,
			ownerHandle: 1,
			ownerName: 1,
			sourceUrl: 1,
			tagline: 1,
			tags: 1,
			title: 1,
		}
	).lean()) as PageRow | null;
	return row ? { ...row, description: text(row.description, BODY_MAX) } : null;
}

export async function eventContent(id: string): Promise<PageRow | null> {
	const { BuildEvent } = await connectedDb();
	const row = (await BuildEvent.findOne(
		{ _id: id, ...LISTED },
		{
			_id: 0,
			description: 1,
			endsAt: 1,
			location: 1,
			mode: 1,
			organizerHandle: 1,
			organizerName: 1,
			prize: 1,
			registrationUrl: 1,
			startsAt: 1,
			tags: 1,
			title: 1,
		}
	).lean()) as PageRow | null;
	return row ? { ...row, description: text(row.description, BODY_MAX) } : null;
}

export async function stackContent(
	reader: PageReader,
	id: string
): Promise<PageRow | null> {
	await connectedDb();
	const stack = await readSharedStack(id, reader.id);
	return stack
		? {
				description: text(stack.description),
				items: stack.items.slice(0, 30).map((item) => ({
					name: item.name,
					path: item.href,
					tagline: text(item.tagline, 160),
				})),
				title: stack.title,
			}
		: null;
}

export async function publisherContent(slug: string): Promise<PageRow | null> {
	const { Brand, Entry } = await connectedDb();
	const row = (await Brand.findOne(
		{ slug },
		{ description: 1, name: 1, verified: 1, website: 1 }
	).lean()) as PageRow | null;
	if (!row) {
		return null;
	}
	const { _id, ...brand } = row;
	const entries = (await Entry.find(
		{ brandId: _id, status: "published" },
		LIST_FIELDS
	)
		.sort({ publishedAt: -1, _id: 1 })
		.limit(LIST_ITEMS)
		.lean()) as PageRow[];
	return {
		...brand,
		description: text(brand.description),
		items: entries.map(listItem),
	};
}

export const LIST_FIELDS = {
	_id: 1,
	componentLibrarySlug: 1,
	componentSlug: 1,
	kind: 1,
	name: 1,
	slug: 1,
	tagline: 1,
} as const;

export function listItem(row: PageRow) {
	return {
		name: row.name,
		path: entryPagePath(row as unknown as Parameters<typeof entryPagePath>[0]),
		tagline: text(row.tagline, 160),
	};
}
