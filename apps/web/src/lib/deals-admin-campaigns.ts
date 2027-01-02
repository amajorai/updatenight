/** Campaign form and deal counts per campaign of the deals admin helpers. */
import type { CampaignStatus, DealKind, DealStatus } from "@updatenight/types";
import {
	changedKeys,
	pickFields,
} from "@updatenight/ui/lib/admin/changed-fields";
import {
	type AdminCampaignRow,
	type AdminDealRow,
	DEAL_KIND_OPTIONS,
	dateInputToDate,
	dateInputToEndOfDay,
	defaultCampaignReminders,
	type FieldErrors,
	isDealStatus,
	isoToDateInput,
	normalizeCountries,
	type ValidationResult,
	WORLDWIDE_CODE,
} from "./deals-admin-shared";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const COMBINING_MARKS = /\p{Mn}/gu;
const NON_SLUG_CHARS = /[^a-z0-9]+/g;
const EDGE_DASHES = /^-+|-+$/g;
const TRAILING_DASHES = /-+$/g;
// ---------------------------------------------------------------------------
// Campaign form
// ---------------------------------------------------------------------------

export interface CampaignFormValues {
	countries: string[];
	description: string;
	/** DateField values ("YYYY-MM-DD"), UTC days. */
	endsAt: string;
	inviteAt: string;
	kinds: DealKind[];
	name: string;
	reminderAt: string;
	slug: string;
	startsAt: string;
	status: CampaignStatus;
}

export type CampaignField = keyof CampaignFormValues;

/** What POST /api/admin/campaigns and PATCH /api/admin/campaigns/:id get. */
export interface CampaignInput {
	countries: string[];
	description?: string;
	endsAt: string;
	inviteAt: string;
	kinds: DealKind[];
	name: string;
	reminderAt: string;
	slug: string;
	startsAt: string;
	status: CampaignStatus;
}

export const EMPTY_CAMPAIGN_FORM: CampaignFormValues = {
	countries: [WORLDWIDE_CODE],
	description: "",
	endsAt: "",
	inviteAt: "",
	kinds: ["software", "shop"],
	name: "",
	reminderAt: "",
	slug: "",
	startsAt: "",
	status: "upcoming",
};

/** "Black Friday 2026" to "black-friday-2026". */
export function slugify(value: string): string {
	return value
		.normalize("NFKD")
		.replace(COMBINING_MARKS, "")
		.toLowerCase()
		.replace(NON_SLUG_CHARS, "-")
		.replace(EDGE_DASHES, "")
		.slice(0, 80)
		.replace(TRAILING_DASHES, "");
}

export function campaignToForm(campaign: AdminCampaignRow): CampaignFormValues {
	return {
		countries: [...campaign.countries],
		description: campaign.description ?? "",
		endsAt: isoToDateInput(campaign.endsAt),
		inviteAt: isoToDateInput(campaign.inviteAt),
		kinds: [...campaign.kinds],
		name: campaign.name,
		reminderAt: isoToDateInput(campaign.reminderAt),
		slug: campaign.slug,
		startsAt: isoToDateInput(campaign.startsAt),
		status: campaign.status,
	};
}

/**
 * The stored moment when the form still shows its day, else null. The form
 * knows only the day, so a day nobody changed must not lose its time.
 */
function keptMoment(day: string, stored: string | undefined): Date | null {
	return stored && day && day === isoToDateInput(stored)
		? new Date(stored)
		: null;
}

/**
 * An invite or reminder day: the typed value, or the default when empty.
 * Must be a real day before the start. A stored moment that was not changed
 * may also be the start itself, as the API allows.
 */
function campaignNoticeDay(
	typed: string,
	fallback: string,
	startsAt: Date | null,
	stored: string | undefined,
	labels: { invalid: string; late: string }
): { date: Date | null; error?: string } {
	const value = typed.trim() || fallback;
	const kept = keptMoment(value, stored);
	const date = kept ?? dateInputToDate(value);
	if (typed.trim() && !date) {
		return { date, error: labels.invalid };
	}
	if (startsAt && date) {
		const lead = startsAt.getTime() - date.getTime();
		if (lead < 0 || (lead === 0 && !kept)) {
			return { date, error: labels.late };
		}
	}
	return { date };
}

interface CampaignDates {
	endsAt: Date;
	inviteAt: Date;
	reminderAt: Date;
	startsAt: Date;
}

type StoredCampaignDates = Pick<
	AdminCampaignRow,
	"endsAt" | "inviteAt" | "reminderAt" | "startsAt"
>;

function validateCampaignDates(
	values: CampaignFormValues,
	errors: FieldErrors<CampaignField>,
	stored?: StoredCampaignDates
): CampaignDates | null {
	const startsAt =
		keptMoment(values.startsAt.trim(), stored?.startsAt) ??
		dateInputToDate(values.startsAt);
	const endsAt =
		keptMoment(values.endsAt.trim(), stored?.endsAt) ??
		dateInputToEndOfDay(values.endsAt);
	if (!startsAt) {
		errors.startsAt = "Pick a start day.";
	}
	if (!endsAt) {
		errors.endsAt = "Pick an end day.";
	} else if (startsAt && endsAt.getTime() <= startsAt.getTime()) {
		errors.endsAt = "The end must be after the start.";
	}

	const defaults = defaultCampaignReminders(values.startsAt);
	const invite = campaignNoticeDay(
		values.inviteAt,
		defaults.inviteAt,
		startsAt,
		stored?.inviteAt,
		{
			invalid: "Pick a valid invite day.",
			late: "Invites must go out before the start.",
		}
	);
	const reminder = campaignNoticeDay(
		values.reminderAt,
		defaults.reminderAt,
		startsAt,
		stored?.reminderAt,
		{
			invalid: "Pick a valid reminder day.",
			late: "Reminders must go out before the start.",
		}
	);
	if (invite.error) {
		errors.inviteAt = invite.error;
	}
	if (reminder.error) {
		errors.reminderAt = reminder.error;
	}

	if (!(startsAt && endsAt && invite.date && reminder.date)) {
		return null;
	}
	return {
		endsAt,
		inviteAt: invite.date,
		reminderAt: reminder.date,
		startsAt,
	};
}

/**
 * Checks the campaign form and builds the request body. Rules: name and a
 * clean slug, endsAt on or after the start day (an end day runs to its last
 * millisecond, so endsAt is always after startsAt), inviteAt and reminderAt
 * before startsAt (empty means the defaults, 30 and 7 days before), at least
 * one country and one kind.
 *
 * `stored` is the campaign being edited. A date whose day was not changed
 * goes back exactly as it is stored, and an emptied description is sent, so
 * that the API removes it.
 */
export function validateCampaignForm(
	values: CampaignFormValues,
	stored?: StoredCampaignDates | null
): ValidationResult<CampaignField, CampaignInput> {
	const errors: FieldErrors<CampaignField> = {};
	const name = values.name.trim();
	const slug = values.slug.trim();

	if (!name) {
		errors.name = "Enter a name.";
	} else if (name.length > 120) {
		errors.name = "Keep the name under 120 characters.";
	}
	if (!SLUG.test(slug)) {
		errors.slug = "Use lower case letters, digits and single dashes.";
	}

	const dates = validateCampaignDates(values, errors, stored ?? undefined);

	const countries = normalizeCountries(values.countries);
	if (countries.length === 0) {
		errors.countries = "Pick at least one country or Worldwide.";
	}
	const kinds = DEAL_KIND_OPTIONS.map((option) => option.value).filter((kind) =>
		values.kinds.includes(kind)
	);
	if (kinds.length === 0) {
		errors.kinds = "Pick at least one kind.";
	}

	if (Object.keys(errors).length > 0 || !dates) {
		return { ok: false, errors };
	}

	const description = values.description.trim();
	return {
		ok: true,
		value: {
			countries,
			...(description || stored ? { description } : {}),
			endsAt: dates.endsAt.toISOString(),
			inviteAt: dates.inviteAt.toISOString(),
			kinds,
			name,
			reminderAt: dates.reminderAt.toISOString(),
			slug,
			startsAt: dates.startsAt.toISOString(),
			status: values.status,
		},
	};
}

/**
 * What to save of an edited campaign: only the fields the admin changed in
 * the form, so a form that was open for a while does not put back the status
 * the calendar job set or what another admin saved. `input` is the checked
 * request body of `values`.
 */
export function changedCampaignPatch(
	campaign: AdminCampaignRow,
	values: CampaignFormValues,
	input: CampaignInput
): Partial<CampaignInput> {
	return pickFields(input, changedKeys(campaignToForm(campaign), values));
}

// ---------------------------------------------------------------------------
// Deal counts per campaign
// ---------------------------------------------------------------------------

export type DealStatusCounts = Record<DealStatus, number>;

/** Counts deals per campaign id and status, for the campaigns list. */
export function countDealsByCampaign(
	deals: readonly Pick<AdminDealRow, "campaignId" | "status">[]
): Map<string, DealStatusCounts> {
	const counts = new Map<string, DealStatusCounts>();
	for (const deal of deals) {
		if (!isDealStatus(deal.status)) {
			continue;
		}
		const current = counts.get(deal.campaignId) ?? {
			draft: 0,
			expired: 0,
			published: 0,
		};
		current[deal.status] += 1;
		counts.set(deal.campaignId, current);
	}
	return counts;
}
