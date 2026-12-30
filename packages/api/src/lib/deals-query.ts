/**
 * The rules of the public deals list, kept pure so they are tested without
 * a database: which deals a visitor sees, in which order, and how a page
 * cursor reads.
 */
import { isObjectId } from "@updatenight/db/object-id";
import {
	DEAL_COUNTRY_PATTERN,
	type DealEntry,
	type DealFeaturedTier,
	type DealPublic,
	WORLDWIDE,
} from "@updatenight/types/deals";
import {
	dealCategorySlug,
	storedDealCategories,
} from "@updatenight/types/taxonomy";

export const DEALS_PAGE_DEFAULT = 24;
export const DEALS_PAGE_MAX = 100;
/** Deeper than this a visitor filters instead of paging. */
const MAX_OFFSET = 10_000;

type Filter = Record<string, unknown>;

/** A country filter value: two letters, upper case, or "WW". */
export function parseDealCountry(value?: string): string | undefined {
	const code = value?.trim().toUpperCase();
	if (!code) {
		return;
	}
	return DEAL_COUNTRY_PATTERN.test(code) ? code : undefined;
}

/**
 * Deals tagged with the country or with "WW" (a worldwide deal is for every
 * country). The "WW" filter itself returns only worldwide deals.
 */
export function countryFilter(country?: string): Filter {
	if (!country) {
		return {};
	}
	return {
		countries: {
			$in: country === WORLDWIDE ? [WORLDWIDE] : [country, WORLDWIDE],
		},
	};
}

/** Campaigns a visitor sees: open or upcoming, and not past their end. */
export function visibleCampaignFilter(now: Date): Filter {
	return { status: { $in: ["open", "upcoming"] }, endsAt: { $gt: now } };
}

export interface PublicDealQuery {
	/** Ids of the campaigns that are visible (see visibleCampaignFilter). */
	campaignIds: unknown[];
	category?: string;
	country?: string;
	kind?: string;
	now: Date;
}

/** Published deals of visible campaigns that have not ended. */
export function publicDealFilter(query: PublicDealQuery): Filter {
	return {
		status: "published",
		campaignId: { $in: query.campaignIds },
		endsAt: { $gt: query.now },
		...countryFilter(query.country),
		...(query.kind ? { kind: query.kind } : {}),
		// Older deals hold the name of the category, not its slug.
		...(query.category
			? { category: { $in: storedDealCategories(query.category) } }
			: {}),
	};
}

/** The list order: hero, pass, featured, then every other deal. */
export const FEATURED_ORDER: readonly DealFeaturedTier[] = [
	"hero",
	"pass",
	"featured",
	"none",
];

export function featuredRank(tier: string | undefined): number {
	const rank = FEATURED_ORDER.indexOf((tier ?? "none") as DealFeaturedTier);
	return rank === -1 ? FEATURED_ORDER.length - 1 : rank;
}

const RANK_FIELD = "featuredRank";
const CURSOR_PATTERN = /^o:(\d{1,6})$/;
const ID_FIELDS = new Set<string>(["campaignId", "entryId"]);

/** The public fields of a deal; nothing about its source or review. */
const PUBLIC_FIELDS = [
	"affiliateUrl",
	"campaignId",
	"category",
	"code",
	"countries",
	"dealUrl",
	"discountPercent",
	"endsAt",
	"entryId",
	"featured",
	"headline",
	"kind",
	"merchantName",
	"merchantUrl",
	"startsAt",
] as const;

/** The public fields as a select string, for reading one deal. */
export const PUBLIC_DEAL_SELECT = PUBLIC_FIELDS.join(" ");

/**
 * The aggregation for one page: matching deals ranked by featured tier,
 * newest first inside a tier, one more row than the page to tell whether
 * another page follows.
 */
export function publicDealPipeline(
	filter: Filter,
	page: { limit: number; offset: number }
): Filter[] {
	const lastRank = FEATURED_ORDER.length - 1;
	return [
		{ $match: filter },
		{
			$addFields: {
				// The tier's place in FEATURED_ORDER; a missing or unknown tier
				// ranks with "none".
				[RANK_FIELD]: {
					$let: {
						vars: { rank: { $indexOfArray: [FEATURED_ORDER, "$featured"] } },
						in: { $cond: [{ $lt: ["$$rank", 0] }, lastRank, "$$rank"] },
					},
				},
			},
		},
		{ $sort: { [RANK_FIELD]: 1, publishedAt: -1, createdAt: -1, _id: -1 } },
		{ $skip: page.offset },
		{ $limit: page.limit + 1 },
		{
			$project: Object.fromEntries(PUBLIC_FIELDS.map((field) => [field, 1])),
		},
	];
}

/** The cursor is the offset of the next page, as an opaque string. */
export function encodeDealCursor(offset: number): string {
	return Buffer.from(`o:${offset}`).toString("base64url");
}

/** The offset a cursor stands for; 0 for none, undefined when it is bad. */
export function decodeDealCursor(cursor?: string): number | undefined {
	if (!cursor) {
		return 0;
	}
	const text = Buffer.from(cursor, "base64url").toString("utf8");
	const match = CURSOR_PATTERN.exec(text);
	if (!match?.[1]) {
		return;
	}
	const offset = Number(match[1]);
	return offset <= MAX_OFFSET ? offset : undefined;
}

type StoredDeal = Record<string, unknown> & { _id: unknown };

function idString(value: unknown): string | undefined {
	return value === undefined || value === null ? undefined : String(value);
}

/** A stored deal as GET /api/deals returns it. */
export function toDealPublic(row: StoredDeal): DealPublic {
	const deal: Record<string, unknown> = { _id: String(row._id) };
	for (const field of PUBLIC_FIELDS) {
		const value = ID_FIELDS.has(field) ? idString(row[field]) : row[field];
		if (value !== undefined && value !== null) {
			deal[field] = value;
		}
	}
	if (typeof deal.category === "string") {
		deal.category = dealCategorySlug(deal.category);
	}
	deal.featured = (row.featured as DealFeaturedTier | undefined) ?? "none";
	return deal as unknown as DealPublic;
}

/**
 * One page of results from the rows the pipeline returned (limit + 1 at
 * most): the deals and, when more follow, the cursor of the next page.
 */
export function dealPage(
	rows: StoredDeal[],
	page: { limit: number; offset: number }
): { deals: DealPublic[]; nextCursor?: string } {
	const deals = rows.slice(0, page.limit).map(toDealPublic);
	return rows.length > page.limit
		? { deals, nextCursor: encodeDealCursor(page.offset + page.limit) }
		: { deals };
}

/** The catalog entry ids of a page of deals, each once, valid ids only. */
export function dealEntryIds(deals: DealPublic[]): string[] {
	const ids = new Set<string>();
	for (const deal of deals) {
		if (deal.entryId && isObjectId(deal.entryId)) {
			ids.add(deal.entryId.toLowerCase());
		}
	}
	return [...ids];
}

/** The fields read from a catalog entry for a deal card. */
export const DEAL_ENTRY_FIELDS = "name slug kind brandId";

export interface DealEntryRow {
	_id: unknown;
	brandId?: unknown;
	kind: string;
	name: string;
	slug: string;
}

export interface DealBrandRow {
	_id: unknown;
	logo?: string;
}

/**
 * The deals with their catalog entry as { name, slug, kind, logo? }. A deal
 * whose entry is missing (or not among the published entries passed in)
 * keeps its entryId and gets no entry.
 */
export function withDealEntries(
	deals: DealPublic[],
	entries: DealEntryRow[],
	brands: DealBrandRow[]
): DealPublic[] {
	const logos = new Map<string, string>();
	for (const brand of brands) {
		if (brand.logo) {
			logos.set(String(brand._id).toLowerCase(), brand.logo);
		}
	}
	const cards = new Map<string, DealEntry>();
	for (const entry of entries) {
		const logo = entry.brandId
			? logos.get(String(entry.brandId).toLowerCase())
			: undefined;
		cards.set(String(entry._id).toLowerCase(), {
			name: entry.name,
			slug: entry.slug,
			kind: entry.kind,
			...(logo ? { logo } : {}),
		});
	}
	return deals.map((deal) => {
		const entry = deal.entryId
			? cards.get(deal.entryId.toLowerCase())
			: undefined;
		return entry ? { ...deal, entry } : deal;
	});
}

/** Counts a click once per visitor and deal in this window. */
export const CLICK_WINDOW_MS = 10 * 60_000;
const CLICK_MEMORY_MAX = 50_000;

/**
 * Remembers recent clicks in memory so one visitor clicking again and
 * again, or a script, does not inflate a deal's count. Per process; the
 * count is a rough interest signal, not billing.
 */
export class ClickLimiter {
	readonly #seen = new Map<string, number>();
	readonly #windowMs: number;
	readonly #max: number;

	constructor(windowMs = CLICK_WINDOW_MS, max = CLICK_MEMORY_MAX) {
		this.#windowMs = windowMs;
		this.#max = max;
	}

	/** True when this click counts, false when it repeats a recent one. */
	admit(identity: string, dealId: string, now: number): boolean {
		const key = `${identity}:${dealId}`;
		const last = this.#seen.get(key);
		if (last !== undefined && now - last < this.#windowMs) {
			return false;
		}
		if (this.#seen.size >= this.#max) {
			this.#prune(now);
		}
		if (this.#seen.size >= this.#max) {
			// Full of fresh clicks: a flood. Count nothing until it calms down.
			return false;
		}
		this.#seen.delete(key);
		this.#seen.set(key, now);
		return true;
	}

	#prune(now: number): void {
		for (const [key, time] of this.#seen) {
			if (now - time >= this.#windowMs) {
				this.#seen.delete(key);
			}
		}
	}
}
