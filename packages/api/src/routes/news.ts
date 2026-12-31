import { zValidator } from "@hono/zod-validator";
import { NEWS_CATEGORIES } from "@updatenight/types/news";
import { canonicalNewsTopic } from "@updatenight/types/tags";
import { Hono } from "hono";
import { z } from "zod";
import { ITEM_ORIGINS, originFilter } from "../lib/item-origin.ts";
import { planKeywordSearch, TEXT_SCORE } from "../lib/keyword-search.ts";
import {
	NEWS_EXCLUDED_FIELDS,
	NEWS_ITEM_SELECT,
	newsPage,
	newsPageParams,
	PUBLISHED_NEWS as PUBLISHED,
} from "../lib/news-list.ts";
import { withOutlets } from "../lib/news-outlets.ts";
import { pageSkip } from "../lib/paged-find.ts";
import {
	admitKeywordSearch,
	publicWriteIdentity,
	SearchLimitError,
} from "../lib/public-writes.ts";
import { logSearchFailure } from "../lib/search-mode.ts";
import type { AppEnv } from "../types.ts";
import { contentViewHandler } from "./content-view-route.ts";

const news = new Hono<AppEnv>();

const DEFAULT_DAYS = 7;
const SEARCH_RATE_LIMITED =
	"Too many searches in a short time. Try again in a minute.";

type Filter = Record<string, unknown>;

function postedSince(days: number): Filter {
	return { postedAt: { $gte: new Date(Date.now() - days * 86_400_000) } };
}

interface Page {
	limit: number;
	skip: number;
}

// Keyword search in the news: the text index on title, topics and summary
// first, best match first. When it finds nothing, the news whose title
// starts with the query, every character of the user taken literally. A
// query of stop words or symbols alone finds nothing. No provider is called.
async function searchNews(q: string, base: Filter, { limit, skip }: Page) {
	const plan = planKeywordSearch(q);
	if (!plan) {
		return { items: [], total: 0 };
	}
	const { News } = await import("@updatenight/db");
	const byText = { ...base, $text: { $search: plan.textSearch } };
	let total = 0;
	try {
		total = await News.countDocuments(byText);
	} catch (error) {
		// The text index is missing or being rebuilt. The title match answers.
		logSearchFailure("news text index lookup failed", error, q);
	}
	if (total > 0) {
		const items = await News.find(byText, { score: TEXT_SCORE })
			.sort({ score: TEXT_SCORE, postedAt: -1 })
			.skip(skip)
			.limit(limit)
			.select(NEWS_EXCLUDED_FIELDS)
			.lean();
		return { items, total };
	}
	const byTitle = {
		...base,
		title: { $regex: plan.prefixPattern, $options: "i" },
	};
	const [items, titleTotal] = await Promise.all([
		News.find(byTitle)
			.sort({ postedAt: -1 })
			.skip(skip)
			.limit(limit)
			.select(NEWS_EXCLUDED_FIELDS)
			.lean(),
		News.countDocuments(byTitle),
	]);
	return { items, total: titleTotal };
}

news.get(
	"/",
	zValidator(
		"query",
		z.object({
			// Without `q` or `topic` the list covers the last 7 days. With one of
			// them the whole archive is read unless `days` is given.
			days: z.coerce.number().int().min(1).max(3650).optional(),
			...newsPageParams(50),
			q: z.string().max(500).optional(),
			fields: z.enum(["list", "full"]).default("list"),
			category: z.enum(NEWS_CATEGORIES).optional(),
			// "curated": stories a person shared; "auto": the automation's finds.
			origin: z.enum(ITEM_ORIGINS).optional(),
			// Any spelling of a topic: "agents" finds the "ai-agents" stories.
			topic: z.string().trim().min(1).max(100).optional(),
		})
	),
	async (c) => {
		const query = c.req.valid("query");
		const { asOf, page, limit, fields, category, origin } = query;
		// A blank `q` is no search: the list is returned as without it.
		const q = query.q?.trim() ? query.q : undefined;
		const topic =
			query.topic && (canonicalNewsTopic(query.topic) || query.topic);
		const days =
			query.days ?? (q === undefined && !topic ? DEFAULT_DAYS : null);
		// Only published news are ever returned, in the list and in the search.
		const base: Filter = {
			...PUBLISHED,
			...(days === null ? {} : postedSince(days)),
			...(category ? { category } : {}),
			...(topic ? { topics: topic } : {}),
			...originFilter(origin),
		};
		if (q !== undefined) {
			// A search costs more than the list, so it shares the plain limit
			// per caller of the keyword search: the account when signed in, the
			// address otherwise. Nothing else is charged.
			try {
				await admitKeywordSearch(
					publicWriteIdentity(c.req.raw.headers, c.get("user")?.id ?? null)
				);
			} catch (error) {
				if (error instanceof SearchLimitError) {
					c.header("Retry-After", String(error.retryAfterSeconds));
					return c.json(
						{
							error: SEARCH_RATE_LIMITED,
							reason: error.reason,
							retryAfterSeconds: error.retryAfterSeconds,
						},
						429
					);
				}
				throw error;
			}
			const found = await searchNews(q, base, {
				limit,
				skip: pageSkip({ limit, page }),
			});
			const items = await withOutlets(found.items as Record<string, unknown>[]);
			return c.json({
				...found,
				items,
				page,
				limit,
				query: q,
				mode: "keyword",
			});
		}
		return c.json(await newsPage(base, { asOf, limit, page }, { fields }));
	}
);

// Published news per category, most used first, for the filter of the news
// page. Without `days` the whole archive is counted; with it, the same
// window as `GET /?days=`, so every count equals the total of the list
// filtered by that category.
news.get(
	"/categories",
	zValidator(
		"query",
		z.object({
			days: z.coerce.number().int().min(1).max(3650).optional(),
			origin: z.enum(ITEM_ORIGINS).optional(),
		})
	),
	async (c) => {
		const { days, origin } = c.req.valid("query");
		const { News } = await import("@updatenight/db");
		const rows = (await News.aggregate([
			{
				$match: {
					...PUBLISHED,
					...(days === undefined ? {} : postedSince(days)),
					...originFilter(origin),
					category: { $in: [...NEWS_CATEGORIES] },
				},
			},
			{ $group: { _id: "$category", count: { $sum: 1 } } },
			{ $sort: { count: -1, _id: 1 } },
		])) as { _id: string; count: number }[];
		c.header("Cache-Control", "public, max-age=300, s-maxage=300");
		return c.json({
			items: rows.map((row) => ({ name: row._id, count: row.count })),
		});
	}
);

const STORY_ID = /^[a-f\d]{24}$/i;
const STORY_NOT_FOUND = "News story not found.";
/** How many merges in a row an old address follows. */
const MAX_MERGE_STEPS = 5;

// One published story with its outlet, for the story's own page on the web
// host. A draft, a missing story and an id that is no ObjectId all answer
// 404 alike.
news.get("/:id", async (c) => {
	const id = c.req.param("id");
	if (!STORY_ID.test(id)) {
		return c.json({ error: STORY_NOT_FOUND }, 404);
	}
	const { News } = await import("@updatenight/db");
	const published = (storyId: unknown) =>
		News.find({ ...PUBLISHED, _id: storyId })
			.select(NEWS_ITEM_SELECT)
			.limit(1)
			.lean() as Promise<Record<string, unknown>[]>;
	let storyId: unknown = id;
	let stories = await published(storyId);
	// A story merged into another one answers with that one; its page then
	// moves to the kept story's address. The kept story can be merged later
	// too, so this follows a few merges, and never a circle without end.
	for (let step = 0; stories.length === 0 && step < MAX_MERGE_STEPS; step++) {
		const [merged] = (await News.find({ _id: storyId, status: "archived" })
			.select("duplicateOf")
			.limit(1)
			.lean()) as { duplicateOf?: unknown }[];
		if (!merged?.duplicateOf) {
			break;
		}
		storyId = merged.duplicateOf;
		stories = await published(storyId);
	}
	const [story] = await withOutlets(stories);
	if (!story) {
		return c.json({ error: STORY_NOT_FOUND }, 404);
	}
	c.header("Cache-Control", "public, max-age=300, s-maxage=300");
	return c.json(story);
});

// One open of a story's page, for its view count.
news.post("/:id/view", contentViewHandler("news", "id"));

export { news };
