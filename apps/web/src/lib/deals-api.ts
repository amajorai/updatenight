import { cache } from "react";
import type { CalendarSeason, DealProposals } from "@/src/lib/deal-proposal";
import {
	type CampaignView,
	DEALS_PAGE_SIZE,
	type DealFilters,
	type DealsPage,
	type DealView,
	dealsApiPath,
} from "@/src/lib/deals";
import { serverFetch } from "@/src/lib/server-api";

/**
 * Every call of the public /deals pages to the deals API, in one place so a
 * change of the API shape is one file to adjust. Each returns null when the
 * call fails, so a failure never looks like "no deals".
 */

/** Open and upcoming campaigns (GET /api/campaigns). */
export const fetchCampaigns = cache(
	async (): Promise<CampaignView[] | null> => {
		try {
			const { campaigns } = await serverFetch<{ campaigns: CampaignView[] }>(
				"/api/campaigns"
			);
			return campaigns;
		} catch {
			return null;
		}
	}
);

/** The coming sales, the soonest first (GET /api/campaigns/calendar). */
export async function fetchDealsCalendar(): Promise<CalendarSeason[] | null> {
	try {
		const { seasons } = await serverFetch<{ seasons: CalendarSeason[] }>(
			"/api/campaigns/calendar"
		);
		return seasons;
	} catch {
		return null;
	}
}

/** The sales a signed-in member can propose a deal for, and its proposals. */
export async function fetchDealProposals(): Promise<DealProposals | null> {
	try {
		return await serverFetch<DealProposals>("/api/deals/propose");
	} catch {
		return null;
	}
}

/** One page of published deals (GET /api/deals) for a resolved campaign. */
export async function fetchDeals(
	filters: DealFilters & { campaign: string; country: string },
	limit = DEALS_PAGE_SIZE
): Promise<DealsPage | null> {
	try {
		return await serverFetch<DealsPage>(dealsApiPath(filters, limit));
	} catch {
		return null;
	}
}

/** Pages read at most when looking up one deal, so a lookup stays bounded. */
const LOOKUP_PAGES = 5;
const LOOKUP_PAGE_SIZE = 100;

/**
 * One published deal of a campaign, for the deal page. The contract has no
 * GET /api/deals/:id yet, so this walks the campaign's list by cursor (every
 * country, at most a few pages). Returns undefined when the deal is not
 * public (draft, expired or unknown) and null when the API call fails.
 */
export const fetchDeal = cache(
	async (
		campaign: string,
		dealId: string
	): Promise<DealView | null | undefined> => {
		let cursor: string | undefined;
		for (let page = 0; page < LOOKUP_PAGES; page++) {
			const result = await fetchDealsAnyCountry(campaign, cursor);
			if (!result) {
				return null;
			}
			const found = result.deals.find((deal) => deal._id === dealId);
			if (found) {
				return found;
			}
			if (!result.nextCursor) {
				return;
			}
			cursor = result.nextCursor;
		}
		return;
	}
);

async function fetchDealsAnyCountry(
	campaign: string,
	cursor: string | undefined
): Promise<DealsPage | null> {
	try {
		return await serverFetch<DealsPage>(
			dealsApiPath({ campaign, cursor }, LOOKUP_PAGE_SIZE)
		);
	} catch {
		return null;
	}
}
