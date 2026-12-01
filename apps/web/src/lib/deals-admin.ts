/**
 * Pure helpers for the deals admin pages (campaigns, deals, merchant
 * contacts): form values, validation, the request bodies sent to the admin
 * API and the filters of the deals list. No React and no server imports, so
 * the rules are unit tested on their own.
 *
 * Only types come from @updatenight/types. The few option lists below are
 * typed against those unions (`satisfies`), so a change of the contract
 * breaks the type check here instead of drifting silently.
 */
import type { AdminMerchantContactRow } from "./deals-admin-shared";

export {
	type CampaignField,
	type CampaignFormValues,
	type CampaignInput,
	campaignToForm,
	countDealsByCampaign,
	type DealStatusCounts,
	EMPTY_CAMPAIGN_FORM,
	slugify,
	validateCampaignForm,
} from "./deals-admin-campaigns";
export {
	ADMIN_DEALS_MAX_PAGES,
	ADMIN_DEALS_PAGE_SIZE,
	adminDealsPath,
	type DealEditPatch,
	type DealField,
	type DealFilters,
	type DealFormValues,
	type DealRejectStatus,
	dealFiltersToQuery,
	dealsForBulkAction,
	dealToForm,
	filterDeals,
	nextDealsPage,
	parseDealFilters,
	publicDealPreviewHref,
	publishDealPatch,
	rejectDealPatch,
	validateDealForm,
} from "./deals-admin-deals";
export {
	type AdminCampaignRow,
	type AdminDealRow,
	type AdminMerchantContactRow,
	adminErrorMessage,
	CAMPAIGN_STATUS_OPTIONS,
	COUNTRY_OPTIONS,
	DEAL_KIND_OPTIONS,
	DEAL_SOURCE_OPTIONS,
	DEAL_STATUS_OPTIONS,
	dateInputToDate,
	dateInputToEndOfDay,
	dateTimeInputToDate,
	defaultCampaignReminders,
	FEATURED_LABELS,
	type FieldErrors,
	formatAdminDate,
	formatCountries,
	INVITE_DAYS_BEFORE,
	isoToDateInput,
	isoToDateTimeInput,
	normalizeCountries,
	REMINDER_DAYS_BEFORE,
	type Serialized,
	toggleCountry,
	unwrapItem,
	unwrapList,
	type ValidationResult,
	WORLDWIDE_CODE,
} from "./deals-admin-shared";

// ---------------------------------------------------------------------------
// Merchant contacts
// ---------------------------------------------------------------------------

/** The only change admin may make to a contact: mark it opted out. */
export function optOutContactPatch(): { optedOut: true } {
	return { optedOut: true };
}

export type ContactFilter = "all" | "reachable" | "opted-out" | "bounced";

/**
 * "reachable" leaves out opted-out, bounced and complained contacts, the
 * same contacts the invite job must skip.
 */
export function filterContacts<
	T extends Pick<
		AdminMerchantContactRow,
		"bounced" | "complained" | "optedOut"
	>,
>(contacts: readonly T[], filter: ContactFilter): T[] {
	switch (filter) {
		case "opted-out":
			return contacts.filter((contact) => contact.optedOut);
		case "bounced":
			return contacts.filter((contact) => contact.bounced);
		case "reachable":
			return contacts.filter(
				(contact) =>
					!(contact.optedOut || contact.bounced || contact.complained)
			);
		default:
			return [...contacts];
	}
}
