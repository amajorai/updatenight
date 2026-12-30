/**
 * The deals calendar and the deal form for signed-in members, without an
 * invite link: what the API sends, the body of a proposal, and the texts.
 * The server decides everything that matters; the checks here only help
 * before the request.
 */
import { WORLDWIDE } from "@updatenight/types/deals";
import {
	type DealBody,
	type DealFormContext,
	type DealFormState,
	dealBody,
	initialDealForm,
} from "./deal-owner-form";
import { countryName } from "./deals-countries";

const SUBMIT_PATH = "/deals/submit";
const DAY_MS = 86_400_000;
const PLACES_SHOWN = 2;
const WWW_RE = /^www\./;

/** One sale as GET /api/campaigns/calendar sends it (dates are ISO strings). */
export interface CalendarSeason {
	countries: string[];
	description?: string;
	endsAt: string;
	name: string;
	/** True once the campaign exists, so it has a page of its own. */
	page: boolean;
	slug: string;
	startsAt: string;
	submissionsOpenAt: string;
	takesProposals: boolean;
}

/** The form for a deal, on a sale when one is given. */
export function submitHref(campaign?: string): string {
	return campaign
		? `${SUBMIT_PATH}?campaign=${encodeURIComponent(campaign)}`
		: SUBMIT_PATH;
}

/** "Worldwide", "Singapore and Malaysia", "Singapore, Malaysia and 8 more". */
export function placesText(countries: readonly string[]): string {
	if (countries.length === 0 || countries.includes(WORLDWIDE)) {
		return countryName(WORLDWIDE);
	}
	const names = countries.map(countryName);
	const rest = names.length - PLACES_SHOWN;
	return rest > 0
		? `${names.slice(0, PLACES_SHOWN).join(", ")} and ${rest} more`
		: names.join(" and ");
}

/** True for a sale of one day, which is shown by its start only. */
export function isOneDaySale(
	season: Pick<CalendarSeason, "endsAt" | "startsAt">
): boolean {
	return Date.parse(season.endsAt) - Date.parse(season.startsAt) <= DAY_MS;
}

/**
 * The last moment of a sale or a deal, so an end at midnight shows the day
 * before. A broken date stays as it is.
 */
export function lastMoment(endsAt: string): string {
	const end = Date.parse(endsAt);
	return Number.isNaN(end) ? endsAt : new Date(end - 1).toISOString();
}

export type SubmissionState = "later" | "open" | "soon";

/** Whether a sale takes deals now, on a known date, or soon. */
export function submissionState(
	season: Pick<CalendarSeason, "submissionsOpenAt" | "takesProposals">,
	now: number
): SubmissionState {
	if (season.takesProposals) {
		return "open";
	}
	return Date.parse(season.submissionsOpenAt) > now ? "later" : "soon";
}

export type ProposalCampaign = DealFormContext["campaign"] & {
	remaining: number;
	submitted: number;
};

export type ProposalState = "ended" | "live" | "refused" | "review";

export interface OwnProposal {
	createdAt: string;
	headline: string;
	id: string;
	merchantName: string;
	state: ProposalState;
}

/** GET /api/deals/propose. */
export interface DealProposals {
	campaigns: ProposalCampaign[];
	checkoutDomains: string[];
	limits: DealFormContext["limits"];
	proposals: OwnProposal[];
}

export const PROPOSAL_STATE_LABELS: Record<ProposalState, string> = {
	ended: "Ended",
	live: "Live",
	refused: "Not accepted",
	review: "In review",
};

export interface ProposalMerchant {
	name: string;
	url: string;
}

function hostOf(url: string): string | null {
	const value = url.trim();
	return URL.canParse(value)
		? new URL(value).hostname.replace(WWW_RE, "") || null
		: null;
}

/** What the shared deal fields need for a sale and a typed-in merchant. */
export function proposalContext(
	overview: DealProposals,
	campaign: ProposalCampaign,
	merchant: ProposalMerchant
): DealFormContext {
	return {
		campaign,
		checkoutDomains: overview.checkoutDomains,
		limits: overview.limits,
		merchant: { ...merchant, host: hostOf(merchant.url) },
		remaining: campaign.remaining,
		slots: [],
		submitted: campaign.submitted,
	};
}

/**
 * The form after another sale was picked: the texts stay, and what depends
 * on the sale (its countries, kinds and dates) starts again.
 */
export function moveToCampaign(
	state: DealFormState,
	context: DealFormContext
): DealFormState {
	const { countries, endsAt, kind, startsAt, worldwide } =
		initialDealForm(context);
	return { ...state, countries, endsAt, kind, startsAt, worldwide };
}

/** Problems of the merchant fields, by field. */
export function merchantProblems(
	merchant: ProposalMerchant
): Record<string, string> {
	const problems: Record<string, string> = {};
	if (!merchant.name.trim()) {
		problems.merchantName = "Enter the name of the product or shop";
	}
	if (!merchant.url.trim()) {
		problems.merchantUrl = "Enter the website";
	} else if (!merchant.url.trim().toLowerCase().startsWith("https://")) {
		problems.merchantUrl = "The website must start with https://";
	}
	return problems;
}

/** The body of POST /api/deals/propose. */
export function proposalBody(
	campaign: string,
	merchant: ProposalMerchant,
	state: DealFormState,
	zone: string
): DealBody & { campaign: string; merchantName: string; merchantUrl: string } {
	return {
		...dealBody(state, zone),
		campaign,
		merchantName: merchant.name.trim(),
		merchantUrl: merchant.url.trim(),
	};
}
