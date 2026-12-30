/** Canonical paths, page text and structured data of the /deals page. */
import { WORLDWIDE } from "@updatenight/types/deals";
import { lastMoment } from "./deal-proposal";
import { countryName } from "./deals-countries";
import { dealMerchant, formatDealDate } from "./deals-display";
import {
	type CampaignView,
	DEFAULT_COUNTRY,
	type DealFilters,
	type DealView,
	dealsHref,
} from "./deals-filters";

/**
 * The canonical path of a list: campaign and country only. Kind, category
 * and cursor views point search engines at the campaign and country page.
 */
export function canonicalDealsPath(filters: DealFilters): string {
	return dealsHref({ campaign: filters.campaign, country: filters.country });
}

/** A filtered or later page repeats its canonical page: noindex, follow. */
export function isRepeatView(filters: DealFilters): boolean {
	return Boolean(filters.cursor || filters.kind || filters.category);
}

/** Title and description of the page for a campaign and country. */
export function dealsPageText(
	campaign: Pick<CampaignView, "name" | "status"> | undefined,
	country: string | undefined
): { description: string; title: string } {
	const place =
		country === WORLDWIDE
			? ", worldwide"
			: ` in ${countryName(country ?? DEFAULT_COUNTRY)}`;
	if (!campaign) {
		return {
			title: `Deals${place}`,
			description: `Software and shop deals${place}, listed by the merchants and the Update Night team.`,
		};
	}
	if (campaign.status === "upcoming") {
		return {
			title: `${campaign.name} deals${place}`,
			description: `${campaign.name} deals${place}, listed ahead of the sale. Merchants can list their deal now.`,
		};
	}
	return {
		title: `${campaign.name} deals${place}`,
		description: `${campaign.name} discounts and codes${place}: software and shop deals with their codes, countries and end dates.`,
	};
}

const TRAILING_STOP = /[.!?]+$/;

/** Title and description of one deal's own page. */
export function dealPageText(
	deal: Pick<
		DealView,
		"discountPercent" | "endsAt" | "entry" | "headline" | "merchantName"
	>,
	campaign: Pick<CampaignView, "name">
): { description: string; title: string } {
	const merchant = dealMerchant(deal);
	const discount =
		typeof deal.discountPercent === "number"
			? `${deal.discountPercent}% off`
			: undefined;
	const until = formatDealDate(lastMoment(deal.endsAt));
	const headline = deal.headline.trim().replace(TRAILING_STOP, "");
	return {
		title: discount
			? `${merchant.name} ${campaign.name} deal: ${discount}`
			: `${merchant.name} ${campaign.name} deal`,
		description: until
			? `${headline}. ${campaign.name} deal from ${merchant.name}, valid until ${until}.`
			: `${headline}. ${campaign.name} deal from ${merchant.name}.`,
	};
}

/** One deal as a schema.org Offer. `url` is its page; the deal link when absent. */
export function offerJsonLd(deal: DealView, url?: string) {
	const merchant = dealMerchant(deal);
	const discount =
		typeof deal.discountPercent === "number"
			? `${deal.discountPercent}% off`
			: undefined;
	const regions = deal.countries
		.map((code) => code.toUpperCase())
		.filter((code) => code !== WORLDWIDE);
	const worldwide = deal.countries.some(
		(code) => code.toUpperCase() === WORLDWIDE
	);
	return {
		"@type": "Offer",
		name: deal.headline,
		description: discount ? `${discount}: ${deal.headline}` : deal.headline,
		url: url ?? deal.dealUrl,
		validFrom: deal.startsAt,
		validThrough: deal.endsAt,
		category: deal.category,
		eligibleRegion:
			worldwide || regions.length === 0
				? undefined
				: regions.map((code) => ({ "@type": "Country", name: code })),
		priceSpecification: discount
			? {
					"@type": "PriceSpecification",
					description: discount,
				}
			: undefined,
		offeredBy: {
			"@type": "Organization",
			name: merchant.name,
			url: deal.merchantUrl,
		},
	};
}

/**
 * Structured data of the list: an ItemList of Offer items in page order.
 * schema.org has no discount percent on Offer, so the percent goes into the
 * description and a PriceSpecification description.
 */
export function dealsJsonLd({
	dealUrl,
	deals,
	name,
	url,
}: {
	/** Absolute URL of a deal's own page; the deal link when absent. */
	dealUrl?: (deal: DealView) => string;
	deals: readonly DealView[];
	name: string;
	url: string;
}) {
	return {
		"@context": "https://schema.org",
		"@type": "ItemList",
		name,
		url,
		numberOfItems: deals.length,
		itemListElement: deals.map((deal, index) => ({
			"@type": "ListItem",
			position: index + 1,
			item: offerJsonLd(deal, dealUrl?.(deal)),
		})),
	};
}
