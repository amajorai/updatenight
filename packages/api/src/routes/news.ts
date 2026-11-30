import { zValidator } from "@hono/zod-validator";
import { NEWS_CATEGORIES } from "@updatenight/types/news";
import { Hono } from "hono";
import { z } from "zod";
import { planKeywordSearch, TEXT_SCORE } from "../lib/keyword-search.ts";
import { pageSkip } from "../lib/paged-find.ts";
import {
	admitKeywordSearch,
	publicWriteIdentity,
	SearchLimitError,
} from "../lib/public-writes.ts";
import { logSearchFailure } from "../lib/search-mode.ts";
import type { AppEnv } from "../types.ts";

const news = new Hono<AppEnv>();

const DEFAULT_DAYS = 7;
const SEARCH_RATE_LIMITED =
	"Too many searches in a short time. Try again in a minute.";

type Filter = Record<string, unknown>;

// Only published news are ever returned or counted, by every route here.
const PUBLISHED: Filter = { status: "published" };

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
			.lean();
		return { items, total };
	}
	const byTitle = {
		...base,
		title: { $regex: plan.prefixPattern, $options: "i" },
	};
	const [items, titleTotal] = await Promise.all([
		News.find(byTitle).sort({ postedAt: -1 }).skip(skip).limit(limit).lean(),
		News.countDocuments(byTitle),
	]);
	return { items, total: titleTotal };
}

/** Fields a news list item carries by default; `fields=full` returns all. */
export const NEWS_LIST_FIELDS =
	"title summary sourceUrl sourceName postedAt topics category sentiment whyItMatters image";

news.get(
	"/",
	zValidator(
		"query",
		z.object({
			// Without `q` the list covers the last 7 days. With `q` the whole
			// archive is searched unless `days` is given.
			days: z.coerce.number().int().min(1).max(3650).optional(),
			// Whole numbers from 1 on: a limit of 0 means "no limit" to MongoDB
			// and would return every match at once.
			page: z.coerce.number().int().min(1).max(10_000).default(1),
			limit: z.coerce.number().int().min(1).max(200).default(50),
			q: z.string().max(500).optional(),
			fields: z.enum(["list", "full"]).default("list"),
			category: z.enum(NEWS_CATEGORIES).optional(),
		})
	),
	async (c) => {
		const query = c.req.valid("query");
		const { page, limit, fields, category } = query;
		// A blank `q` is no search: the list is returned as without it.
		const q = query.q?.trim() ? query.q : undefined;
		const days = query.days ?? (q === undefined ? DEFAULT_DAYS : null);
		// Only published news are ever returned, in the list and in the search.
		const base: Filter = {
			...PUBLISHED,
			...(days === null ? {} : postedSince(days)),
			...(category ? { category } : {}),
		};
		const skip = pageSkip({ limit, page });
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
			const found = await searchNews(q, base, { limit, skip });
			return c.json({ ...found, page, limit, query: q, mode: "keyword" });
		}
		const { News } = await import("@updatenight/db");
		const listQuery = News.find(base)
			.sort({ postedAt: -1 })
			.skip(skip)
			.limit(limit);
		if (fields === "list") {
			listQuery.select(NEWS_LIST_FIELDS);
		}
		const [items, total] = await Promise.all([
			listQuery.lean(),
			News.countDocuments(base),
		]);
		return c.json({ items, total, page, limit });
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
		})
	),
	async (c) => {
		const { days } = c.req.valid("query");
		const { News } = await import("@updatenight/db");
		const rows = (await News.aggregate([
			{
				$match: {
					...PUBLISHED,
					...(days === undefined ? {} : postedSince(days)),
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

export { news };
