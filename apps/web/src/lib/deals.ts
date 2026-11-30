/**
 * Pure helpers of the public /deals page: URL filters, the country picker
 * order, the country rule, deal order, the campaign shown by default and
 * the share links. No Next.js imports, so the unit tests run them directly.
 */
export {
	countryName,
	dealMatchesCountry,
	moreCountries,
	orderCountries,
	QUICK_COUNTRIES,
} from "./deals-countries";
export {
	type Countdown,
	compareDeals,
	countdownTo,
	DEAL_KIND_LABELS,
	dealAnchorId,
	dealMerchant,
	dealOutbound,
	formatCountdown,
	formatDealDate,
	pickCampaign,
	type ShareTarget,
	shareLinks,
	sortDeals,
	splitHeroDeals,
} from "./deals-display";
export {
	type CampaignView,
	campaignPath,
	DEALS_PAGE_SIZE,
	DEALS_PATH,
	DEFAULT_COUNTRY,
	type DealEntryView,
	type DealFilters,
	type DealsPage,
	type DealView,
	dealFiltersQuery,
	dealPath,
	dealsApiPath,
	dealsHref,
	effectiveCountry,
	HERO_SLOTS_PER_COUNTRY,
	normalizeCountry,
	parseCampaignSlug,
	parseDealFilters,
	parseDealId,
	toDealKind,
} from "./deals-filters";
export {
	canonicalDealsPath,
	dealPageText,
	dealsJsonLd,
	dealsPageText,
	isRepeatView,
	offerJsonLd,
} from "./deals-seo";
