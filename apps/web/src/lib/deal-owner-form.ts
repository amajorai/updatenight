/**
 * The merchant deal form (/deals/submit): what the server sends for a form
 * link, the state of the inputs, and the body of a submit. The server
 * decides everything that matters (merchant, campaign, status, position);
 * the checks here only help the merchant before the request.
 */
import { moveZonedInput, zonedInputToIso } from "@updatenight/ui/lib/time-zone";

export const WORLDWIDE = "WW";

export type DealKind = "software" | "shop";

export interface DealSlotOffer {
	name: string;
	per: "campaign" | "year";
	priceUsd: number;
	slot: string;
}

export interface DealFormContext {
	campaign: {
		countries: string[];
		endsAt: string;
		kinds: DealKind[];
		name: string;
		slug: string;
		startsAt: string;
	};
	checkoutDomains: string[];
	limits: {
		codeMax: number;
		countriesMax: number;
		dealsPerMerchantPerCampaign: number;
		headlineMax: number;
		headlineMin: number;
		urlMax: number;
	};
	merchant: { host: string | null; name: string; url: string };
	remaining: number;
	slots: DealSlotOffer[];
	submitted: number;
}

export interface DealFormState {
	code: string;
	countries: string[];
	dealUrl: string;
	discountPercent: string;
	/** A datetime-local value in the viewer's time zone, or "". */
	endsAt: string;
	headline: string;
	inviteMe: boolean;
	kind: DealKind | "";
	startsAt: string;
	worldwide: boolean;
}

/** Countries offered when the campaign runs worldwide. */
export const COMMON_COUNTRIES: readonly string[] = [
	"SG",
	"MY",
	"ID",
	"TH",
	"PH",
	"VN",
	"US",
	"GB",
	"AU",
	"IN",
	"JP",
	"KR",
];

const COUNTRY_NAMES: Record<string, string> = {
	[WORLDWIDE]: "Worldwide",
	SG: "Singapore",
	MY: "Malaysia",
	ID: "Indonesia",
	TH: "Thailand",
	PH: "Philippines",
	VN: "Vietnam",
	BN: "Brunei",
	KH: "Cambodia",
	LA: "Laos",
	MM: "Myanmar",
	US: "United States",
	GB: "United Kingdom",
	AU: "Australia",
	IN: "India",
	JP: "Japan",
	KR: "South Korea",
	CN: "China",
	HK: "Hong Kong",
	TW: "Taiwan",
};

export function countryLabel(code: string): string {
	return COUNTRY_NAMES[code] ?? code;
}

/** True when the campaign takes deals for every country. */
export function isWorldwideCampaign(countries: readonly string[]): boolean {
	return countries.length === 0 || countries.includes(WORLDWIDE);
}

/** The countries the form offers next to "Worldwide". */
export function countryChoices(countries: readonly string[]): string[] {
	return isWorldwideCampaign(countries)
		? [...COMMON_COUNTRIES]
		: countries.filter((code) => code !== WORLDWIDE);
}

export function initialDealForm(context: DealFormContext): DealFormState {
	const { kinds, countries } = context.campaign;
	return {
		headline: "",
		discountPercent: "",
		code: "",
		worldwide: isWorldwideCampaign(countries),
		countries: [],
		startsAt: "",
		endsAt: "",
		dealUrl: "",
		kind: kinds.length === 1 && kinds[0] ? kinds[0] : "",
		inviteMe: false,
	};
}

/** The form with its dates in another zone, at the same instants. */
export function moveDealForm(
	state: DealFormState,
	from: string,
	to: string
): DealFormState {
	return {
		...state,
		endsAt: moveZonedInput(state.endsAt, from, to),
		startsAt: moveZonedInput(state.startsAt, from, to),
	};
}

const WHOLE_NUMBER_RE = /^\d{1,3}$/;

/** The deal's own fields of a submit. */
export interface DealBody {
	code?: string;
	countries: string[];
	dealUrl: string;
	discountPercent?: number;
	endsAt?: string;
	headline: string;
	kind?: DealKind;
	startsAt?: string;
}

export interface DealFormBody extends DealBody {
	inviteMe: boolean;
	token: string;
}

/** The deal's own fields; `zone` is the zone the dates were typed in. */
export function dealBody(state: DealFormState, zone: string): DealBody {
	const discount = state.discountPercent.trim();
	const code = state.code.trim();
	const startsAt = zonedInputToIso(state.startsAt, zone);
	const endsAt = zonedInputToIso(state.endsAt, zone);
	return {
		headline: state.headline.trim(),
		...(WHOLE_NUMBER_RE.test(discount)
			? { discountPercent: Number(discount) }
			: {}),
		...(code ? { code } : {}),
		countries: state.worldwide ? [WORLDWIDE] : [...state.countries],
		...(startsAt ? { startsAt } : {}),
		...(endsAt ? { endsAt } : {}),
		dealUrl: state.dealUrl.trim(),
		...(state.kind ? { kind: state.kind } : {}),
	};
}

/**
 * The body of a submit. Nothing about the merchant or the campaign is in
 * it: the server reads both from the signed link.
 */
export function dealFormBody(
	token: string,
	state: DealFormState,
	zone: string
): DealFormBody {
	return { token, ...dealBody(state, zone), inviteMe: state.inviteMe };
}

/**
 * Problems the form can show before a request, by field. The server checks
 * all of it again and has the last word.
 */
export function dealFormProblems(
	state: DealFormState,
	context: DealFormContext,
	zone: string
): Record<string, string> {
	const problems: Record<string, string> = {};
	const headline = state.headline.trim();
	if (headline.length < context.limits.headlineMin) {
		problems.headline = "Describe the deal in a few words";
	} else if (headline.length > context.limits.headlineMax) {
		problems.headline = "The headline is too long";
	}
	const discount = state.discountPercent.trim();
	if (discount) {
		const value = WHOLE_NUMBER_RE.test(discount) ? Number(discount) : 0;
		if (value < 1 || value > 100) {
			problems.discountPercent = "Use a whole number from 1 to 100";
		}
	}
	if (!(state.worldwide || state.countries.length > 0)) {
		problems.countries = "Pick at least one country";
	}
	if (!state.dealUrl.trim()) {
		problems.dealUrl = "Enter the link to the deal";
	} else if (!state.dealUrl.trim().toLowerCase().startsWith("https://")) {
		problems.dealUrl = "The link must start with https://";
	}
	if (context.campaign.kinds.length !== 1 && !state.kind) {
		problems.kind = "Choose software or shop";
	}
	if (state.startsAt && !zonedInputToIso(state.startsAt, zone)) {
		problems.startsAt = "Enter a valid date and time";
	}
	if (state.endsAt && !zonedInputToIso(state.endsAt, zone)) {
		problems.endsAt = "Enter a valid date and time";
	}
	return problems;
}

/** "$29 per campaign" for a slot offer. Prices come from the server. */
export function slotPriceLabel(offer: DealSlotOffer): string {
	return `$${offer.priceUsd} per ${offer.per}`;
}

const TOO_MANY_REQUESTS = 429;

/**
 * Whether the API could not answer now, which says nothing about the link:
 * it is down, it broke, or it got too many requests.
 */
export function isApiAway(status: number): boolean {
	return status >= 500 || status === TOO_MANY_REQUESTS;
}

/** What a refused link shows, by the reason the server gives. */
export function refusalMessage(reason: string | undefined): {
	text: string;
	title: string;
} {
	if (reason === "expired") {
		return {
			title: "This campaign is over",
			text: "The form closed when the campaign ended. Watch for the invite to the next one.",
		};
	}
	if (reason === "unavailable") {
		return {
			title: "The form is not available right now",
			text: "Please try again later.",
		};
	}
	return {
		title: "This link is not valid",
		text: "Open the link from your invite email again. Links are personal and can not be shared or edited.",
	};
}
