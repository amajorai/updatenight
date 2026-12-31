import type { CatalogEntryKind } from "@updatenight/types/entry";
import type { ItemOrigin } from "@updatenight/types/origin";
import { canonicalTag } from "@updatenight/types/tags";
import { normalizeCategory } from "@updatenight/types/taxonomy";
import { originFilter } from "./item-origin.ts";
import { TEXT_SCORE } from "./keyword-search.ts";
import { pageSkip } from "./paged-find.ts";

export interface EntryListFilters {
	/** A comma list; the slug and the name of a category find the same entries. */
	category?: string;
	componentLibrarySlug?: string;
	/**
	 * Leave single components out of a list that names no kind and no
	 * library, so their libraries are not buried under them.
	 */
	hideComponents?: boolean;
	kind?: CatalogEntryKind;
	/** "curated": entries a person picked; "auto": the automation's finds. */
	origin?: ItemOrigin;
	/**
	 * "real": only entries whose picture is a real image, not GitHub's
	 * generated link preview. Galleries use it to lead with pictures.
	 */
	picture?: "real";
	pricing?: string;
	q?: string;
	/** A comma list; every spelling of a tag finds the same entries. */
	tags?: string;
}

export interface EntryListPagination {
	limit: number;
	offset?: number;
	page: number;
}

export interface EntryListPage {
	limit: number;
	offset: number;
	page: number;
	skip: number;
}

/**
 * Fields a catalog list response carries by default. `source.kind` is read
 * only to answer the entry's `origin`; `source` itself is never sent. Every
 * other field here is read
 * by at least one list caller (web, CLI, native, MCP). Heavy fields such as
 * `body` and `screenshots` need `fields=full`.
 */
export const ENTRY_LIST_FIELDS =
	"kind slug name tagline description homepageUrl repoUrl docsUrl installSnippet categories tags pricing ogImage logo sponsored featured status brandId publishedAt sharedAt parentLibraryId componentLibrarySlug componentSlug componentPreview componentChangedAt github.changedAt github.pushedAt github.stars source.kind";

/**
 * An entry row of the home feeds (For you, Trending) also carries its stored
 * gallery, which the row shows as a carousel when it has 2 or more pictures,
 * and the pictures and videos of its source.
 */
export const FEED_ENTRY_FIELDS = `${ENTRY_LIST_FIELDS} screenshots media`;

/**
 * Internal fields every public answer with whole entries leaves out: the
 * detail, the sponsors and a list with `fields=full`. `source.kind` stays
 * only to answer the entry's `origin`, and is dropped before sending.
 */
export const ENTRY_DETAIL_EXCLUDED_FIELDS =
	"-source.ref -addedBy -aiModel -aiProcessed -aiProcessedAt -componentSyncNote -github.error -dedupeKeys -safetyFlags";

/** GitHub's generated link previews: text cards, not real pictures. */
export const GITHUB_PREVIEW_IMAGE =
	/^https:\/\/opengraph\.githubassets\.com\/|\/covers\/[a-z-]+\/[^/?#]+-card\.png(?:[?#]|$)/i;

const splitFilterValues = (value: string): string[] =>
	value
		.split(",")
		.map((part) => part.trim())
		.filter(Boolean);

/**
 * The stored names a category filter looks for. Entries carry the name
 * ("Developer Tools"), callers send the slug, the name or an older word for it
 * ("cli"). The text as given stays in the list: some entries still carry a
 * category from before the fixed names.
 */
const storedCategories = (value: string): string[] => [
	...new Set(
		splitFilterValues(value).flatMap((category) => {
			const name = normalizeCategory(category);
			return name ? [name, category] : [category];
		})
	),
];

export const buildEntryListFilter = (
	filters: EntryListFilters
): Record<string, unknown> => {
	const filter: Record<string, unknown> = {
		status: "published",
		...originFilter(filters.origin),
	};

	if (filters.kind) {
		filter.kind = filters.kind;
	} else if (filters.hideComponents && !filters.componentLibrarySlug) {
		filter.kind = { $ne: "component" };
	}

	if (filters.category) {
		const categories = storedCategories(filters.category);
		if (categories.length === 1) {
			filter.categories = categories[0];
		} else if (categories.length > 1) {
			filter.categories = { $in: categories };
		}
	}

	if (filters.componentLibrarySlug) {
		filter.componentLibrarySlug = filters.componentLibrarySlug;
	}

	if (filters.pricing) {
		filter.pricing = filters.pricing;
	}

	if (filters.picture === "real") {
		filter.ogImage = { $type: "string", $not: GITHUB_PREVIEW_IMAGE };
	}

	const query = filters.q?.trim();
	if (query) {
		filter.$text = { $search: query };
	}

	if (filters.tags) {
		// A tag without letters or digits is on nothing, so it stays as given.
		const tags = [
			...new Set(
				splitFilterValues(filters.tags).map((tag) => canonicalTag(tag) || tag)
			),
		];
		if (tags.length === 1) {
			filter.tags = tags[0];
		} else if (tags.length > 1) {
			filter.tags = { $in: tags };
		}
	}

	return filter;
};

/**
 * The orders a list can be asked for, besides the mix of single components:
 * the best match of a search first, newest in the catalog first, last changed
 * first, or most GitHub stars first.
 */
export const ENTRY_LIST_SORTS = ["best", "newest", "updated", "stars"] as const;
export type EntryListSort = (typeof ENTRY_LIST_SORTS)[number];

/** The order of a list that names none: a search opens with its best match. */
export function defaultEntryListSort(q: string | undefined): EntryListSort {
	return q?.trim() ? "best" : "newest";
}

export type EntryListOrder = Record<string, 1 | -1 | typeof TEXT_SCORE>;

/**
 * The database order of a list. "updated" reads what each kind keeps: a
 * single component the day the sync last saw it appear or change, every
 * other kind the last push to its GitHub repository. Entries without the
 * date or without stars come after the ones that have it, newest first.
 * The id settles ties, so pages never overlap; the entry indexes end the same
 * way, so a list without a search does not sort in memory.
 *
 * "best" needs a search: any other list answers it newest first. The newest
 * list has no id at its end, because its indexes have none and already give
 * equal dates one fixed order. A search and the components of one library are
 * sorted in memory in any case, and there every component of one sync has the
 * same date, so those two do end with the id.
 */
export function entryListSort(
	sort: EntryListSort,
	kind?: CatalogEntryKind,
	list: Pick<EntryListFilters, "componentLibrarySlug" | "q"> = {}
): EntryListOrder {
	const searched = Boolean(list.q?.trim());
	if (sort === "best" && searched) {
		return { score: TEXT_SCORE, _id: 1 };
	}
	if (sort === "updated") {
		return kind === "component"
			? { componentChangedAt: -1, publishedAt: -1, _id: 1 }
			: { "github.pushedAt": -1, publishedAt: -1, _id: 1 };
	}
	if (sort === "stars") {
		return { "github.stars": -1, publishedAt: -1, _id: 1 };
	}
	return searched || list.componentLibrarySlug
		? { publishedAt: -1, _id: 1 }
		: { publishedAt: -1 };
}

export const buildEntryListPage = ({
	limit,
	page,
	offset,
}: EntryListPagination): EntryListPage => {
	const skip = offset ?? pageSkip({ limit, page });

	return {
		limit,
		offset: skip,
		page: Math.floor(skip / limit) + 1,
		skip,
	};
};
