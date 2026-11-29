/**
 * The merchant deal form (/deals/submit): what the server sends for a form
 * link, the state of the inputs, and the body of a submit. The server
 * decides everything that matters (merchant, campaign, status, position);
 * the checks here only help the merchant before the request.
 */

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
	/** A datetime-local value in the visitor's own time zone, or "". */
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

const LOCAL_INPUT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/;

function pad(value: number): string {
	return String(value).padStart(2, "0");
}

/** An instant as a datetime-local value in the visitor's time zone. */
export function isoToLocalInput(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) {
		return "";
	}
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** A datetime-local value as an instant, or undefined when it is empty or wrong. */
export function localInputToIso(value: string): string | undefined {
	const text = value.trim();
	if (!LOCAL_INPUT_RE.test(text)) {
		return;
	}
	const date = new Date(text);
	return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

const WHOLE_NUMBER_RE = /^\d{1,3}$/;

export interface DealFormBody {
	code?: string;
	countries: string[];
	dealUrl: string;
	discountPercent?: number;
	endsAt?: string;
	headline: string;
	inviteMe: boolean;
	kind?: DealKind;
	startsAt?: string;
	token: string;
}

/**
 * The body of a submit. Nothing about the merchant or the campaign is in
 * it: the server reads both from the signed link.
 */
export function dealFormBody(
	token: string,
	state: DealFormState
): DealFormBody {
	const discount = state.discountPercent.trim();
	const code = state.code.trim();
	const startsAt = localInputToIso(state.startsAt);
	const endsAt = localInputToIso(state.endsAt);
	return {
		token,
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
		inviteMe: state.inviteMe,
	};
}

/**
 * Problems the form can show before a request, by field. The server checks
 * all of it again and has the last word.
 */
export function dealFormProblems(
	state: DealFormState,
	context: DealFormContext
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
	if (!state.dealUrl.trim().toLowerCase().startsWith("https://")) {
		problems.dealUrl = "The link must start with https://";
	}
	if (context.campaign.kinds.length !== 1 && !state.kind) {
		problems.kind = "Choose software or shop";
	}
	if (state.startsAt && !localInputToIso(state.startsAt)) {
		problems.startsAt = "Enter a valid date and time";
	}
	if (state.endsAt && !localInputToIso(state.endsAt)) {
		problems.endsAt = "Enter a valid date and time";
	}
	return problems;
}

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	timeZone: "Asia/Singapore",
});

/** A campaign instant in Singapore time, "12 Dec 2026, 00:00". */
export function formatCampaignInstant(iso: string): string {
	const date = new Date(iso);
	return Number.isNaN(date.getTime()) ? "" : DATE_FORMAT.format(date);
}

/** "$29 per campaign" for a slot offer. Prices come from the server. */
export function slotPriceLabel(offer: DealSlotOffer): string {
	return `$${offer.priceUsd} per ${offer.per}`;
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
