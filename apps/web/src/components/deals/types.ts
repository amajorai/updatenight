/**
 * Small shared types of the deals UI (from the Designer's handoff). Deals
 * and campaigns themselves use DealView and CampaignView from lib/deals.
 */

/** Countries with a drawn flag; any other code shows its letters. */
export type FlagCountry =
	| "SG"
	| "MY"
	| "ID"
	| "TH"
	| "PH"
	| "VN"
	| "US"
	| "GB"
	| "AU"
	| "JP"
	| "IN";

export type DealTier = "free" | "featured" | "hero" | "pass";
export type DealCurrency = "USD" | "SGD";
