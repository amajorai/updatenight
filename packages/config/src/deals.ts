/**
 * Deals: the paid positions of a deal, the switch that sells them, and the
 * rules of the merchant form. This is the one place prices come from.
 *
 * THE PRICES ARE PROPOSALS (deals plan, 29 Nov 2026). The owner has not
 * approved them, so the checkout stays off (DEALS_CHECKOUT_ENABLED) until
 * the owner does. What a buyer pays is the price of the Polar product the
 * server picks for the slot; nothing a browser sends changes it.
 */

export const DEAL_SLOT_TIERS = {
	"deal-featured": {
		slot: "deal-featured",
		name: "Featured deal",
		/** The Deal.featured value a paid order gives. */
		featured: "featured",
		priceUsd: 29,
		/** Sold per campaign: the position ends with the campaign. */
		per: "campaign",
		maxPerCountry: null,
		/** The setting that names the Polar product of this slot. */
		productEnv: "POLAR_PRODUCT_DEAL_FEATURED",
	},
	"deal-hero": {
		slot: "deal-hero",
		name: "Campaign hero",
		featured: "hero",
		priceUsd: 199,
		per: "campaign",
		/** Hero slots of one campaign in one country. Full means refused. */
		maxPerCountry: 3,
		productEnv: "POLAR_PRODUCT_DEAL_HERO",
	},
	"deal-pass": {
		slot: "deal-pass",
		name: "Deal Pass",
		featured: "pass",
		priceUsd: 99,
		/** Sold per year: featured in every campaign for 365 days. */
		per: "year",
		maxPerCountry: null,
		productEnv: "POLAR_PRODUCT_DEAL_PASS",
	},
} as const;

export type DealSlot = keyof typeof DEAL_SLOT_TIERS;

export const DEAL_SLOTS = Object.keys(DEAL_SLOT_TIERS) as [
	DealSlot,
	...DealSlot[],
];

export function isDealSlot(value: unknown): value is DealSlot {
	return typeof value === "string" && Object.hasOwn(DEAL_SLOT_TIERS, value);
}

/** How long a Deal Pass runs from its payment. */
export const DEAL_PASS_DAYS = 365;

/**
 * TODO(deals phase 3, Singapore shops): shop deals are priced in SGD
 * (proposals: Featured S$39, Hero S$249, Deal Pass S$129). They need their
 * own Polar products and a currency choice at checkout. Until then every
 * slot is sold in USD and this switch stays false; nothing reads the SGD
 * numbers to charge anybody.
 */
export const DEAL_SLOT_SGD_ENABLED = false;
export const DEAL_SLOT_SGD_PRICES: Record<DealSlot, number> = {
	"deal-featured": 39,
	"deal-hero": 249,
	"deal-pass": 129,
};

/**
 * The switch of the featured checkout. Off unless the value is exactly
 * "true": unset, empty, "1", "yes" and "TRUE" all mean off.
 */
export const DEALS_CHECKOUT_ENV = "DEALS_CHECKOUT_ENABLED";

export function dealsCheckoutEnabled(
	env: Record<string, string | undefined>
): boolean {
	return env[DEALS_CHECKOUT_ENV] === "true";
}

/** Limits of the merchant form, shared by the form and the server. */
export const DEAL_FORM_LIMITS = {
	headlineMin: 8,
	headlineMax: 120,
	codeMax: 40,
	urlMax: 2048,
	countriesMax: 30,
	/** Deals one merchant can submit for one campaign. */
	dealsPerMerchantPerCampaign: 5,
} as const;

/**
 * Checkout and store hosts a deal link may point to besides the merchant's
 * own domain. A link passes when its host is one of these or a subdomain
 * of one. A starting list: review it before the first campaign.
 */
export const DEAL_CHECKOUT_DOMAINS: readonly string[] = [
	"buy.stripe.com",
	"gumroad.com",
	"lemonsqueezy.com",
	"paddle.com",
	"polar.sh",
	"onfastspring.com",
	"myshopify.com",
	"appsumo.com",
];

/** The country value of a worldwide deal (WORLDWIDE in the deals types). */
const WORLDWIDE_CODE = "WW";

/**
 * The first country in which a new hero deal finds no free slot, or null
 * when it fits. `taken` holds the countries of every hero deal that already
 * has a slot in the campaign. A hero for a country shows next to the
 * worldwide heroes, so those count for every country; a worldwide hero
 * shows in every country, so it needs a free slot in each country that has
 * a hero and among the worldwide ones.
 */
export function fullHeroCountry(
	taken: readonly (readonly string[])[],
	wanted: readonly string[],
	max: number
): string | null {
	const worldwide = wanted.length === 0 || wanted.includes(WORLDWIDE_CODE);
	const countries = worldwide
		? [...new Set([WORLDWIDE_CODE, ...taken.flat()])]
		: [...new Set(wanted)];
	for (const country of countries) {
		const shown = taken.filter(
			(list) => list.includes(country) || list.includes(WORLDWIDE_CODE)
		).length;
		if (shown >= max) {
			return country;
		}
	}
	return null;
}

/** Deal.featured values, lowest position first. */
const DEAL_FEATURED_ORDER = ["none", "featured", "pass", "hero"] as const;

/**
 * The Deal.featured values a paid slot may replace: only lower positions,
 * so paying for a featured deal never takes a hero position away.
 */
export function dealPositionsBelow(slot: DealSlot): string[] {
	const position = DEAL_FEATURED_ORDER.indexOf(DEAL_SLOT_TIERS[slot].featured);
	return DEAL_FEATURED_ORDER.slice(0, position);
}
