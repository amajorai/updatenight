import { z } from "zod";
import {
	type OutletBrandRow,
	type StoryWithOutlet,
	withOutlets,
	withOutletsFrom,
} from "./news-outlets.ts";
import { type Page, type PageQuery, pageSkip } from "./paged-find.ts";

type Filter = Record<string, unknown>;

// Only published news are ever returned or counted by the public routes.
export const PUBLISHED_NEWS: Filter = { status: "published" };

/**
 * Fields a news list item carries by default; `fields=full` returns all
 * but the internal ones (NEWS_EXCLUDED_FIELDS).
 * `source.kind` is read only to answer the story's `origin`; `source` itself
 * is never sent.
 */
export const NEWS_LIST_FIELDS =
	"title summary sourceUrl sourceName postedAt topics category sentiment whyItMatters image media compiled.sources source.kind";

// What a list query reads: the list fields and the reference to the outlet,
// which the answer swaps for the outlet's profile.
const NEWS_LIST_SELECT = `${NEWS_LIST_FIELDS} brandId`;

/**
 * Internal fields every public answer with whole stories leaves out: the
 * search and a list with `fields=full`. `source.kind` stays only to answer
 * the story's `origin`, and is dropped before sending.
 */
export const NEWS_EXCLUDED_FIELDS =
	"-source.ref -sourceKey -aiModel -aiProcessed -aiProcessedAt -imageSource -imageCheckedAt -imageSkip -imageOrigin -mediaCheckedAt";

/**
 * What the page of one story reads (`GET /api/news/:id`): the list fields,
 * the takeaways, the last change, the view count, the other outlets that
 * covered it, the text of a compiled article (its sources are a list field)
 * and the outlet reference.
 */
export const NEWS_ITEM_SELECT = `${NEWS_LIST_SELECT} keyTakeaways updatedAt viewCount extraSources compiled.paragraphs compiled.compiledAt`;

/** The page and limit of a news list, validated alike by every news list. */
export function newsPageParams(defaultLimit: number) {
	return {
		// Whole numbers from 1 on: a limit of 0 means "no limit" to MongoDB
		// and would return every match at once.
		page: z.coerce.number().int().min(1).max(10_000).default(1),
		limit: z.coerce.number().int().min(1).max(200).default(defaultLimit),
		// The list as it was at this moment. A reader who loads page 2 later
		// sends the time of page 1, so stories that came in since do not push
		// the ones on screen onto the next page.
		asOf: z.iso.datetime({ offset: true }).pipe(z.coerce.date()).optional(),
	};
}

interface NewsPageQuery extends PageQuery {
	/** Leaves out the stories that came in after this moment. */
	asOf?: Date;
}

interface NewsPageOptions {
	/** "full" returns every field of a story but the internal ones. */
	fields?: "full" | "list";
	/**
	 * The publishers of the stories when the caller already holds them (the
	 * stories of one publisher), so no publisher query runs.
	 */
	outletBrands?: readonly OutletBrandRow[];
}

/**
 * One page of the news in `matching`, newest first, each story with its
 * outlet, and the count of every match.
 */
export async function newsPage(
	matching: Filter,
	query: NewsPageQuery,
	options: NewsPageOptions = {}
): Promise<Page<StoryWithOutlet<Record<string, unknown>>>> {
	const { News } = await import("@updatenight/db");
	const filter: Filter = query.asOf
		? { ...matching, ingestedAt: { $lte: query.asOf } }
		: matching;
	const listQuery = News.find(filter)
		.sort({ postedAt: -1 })
		.skip(pageSkip(query))
		.limit(query.limit)
		.select(
			options.fields === "full" ? NEWS_EXCLUDED_FIELDS : NEWS_LIST_SELECT
		);
	const [stories, total] = await Promise.all([
		listQuery.lean() as Promise<Record<string, unknown>[]>,
		News.countDocuments(filter),
	]);
	const items = options.outletBrands
		? withOutletsFrom(stories, options.outletBrands)
		: await withOutlets(stories);
	return { items, total, page: query.page, limit: query.limit };
}
