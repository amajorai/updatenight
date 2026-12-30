/**
 * The one way a deal goes into the database: the owner form, the admin API
 * and the scraper all call createDeal. It checks and normalizes the input,
 * keeps every deal that is not an admin's in draft until somebody verifies it, and
 * never puts a second deal in for the same link and campaign.
 */
import {
	CAMPAIGN_INVITE_DAYS_BEFORE,
	CAMPAIGN_REMINDER_DAYS_BEFORE,
	DEAL_COUNTRY_PATTERN,
	DEAL_FEATURED_TIERS,
	DEAL_KINDS,
	DEAL_STATUSES,
	type DealFeaturedTier,
	type DealKind,
	type DealSource,
	type DealStatus,
	WORLDWIDE,
} from "@updatenight/types/deals";
import { dealCategorySlug } from "@updatenight/types/taxonomy";
import { isDuplicateKeyError } from "./duplicate-key.ts";
import { Campaign } from "./models/campaign.model.ts";
import { Deal } from "./models/deal.model.ts";
import { isObjectId } from "./object-id.ts";

const DAY_MS = 86_400_000;
const MAX_DISCOUNT_PERCENT = 100;
const MAX_TEXT_LENGTH = 300;
const MAX_CODE_LENGTH = 64;
const MAX_URL_LENGTH = 2048;

/** A deal input that cannot be stored; the message says which field. */
export class DealInputError extends Error {
	readonly field: string;
	constructor(field: string, message: string) {
		super(message);
		this.name = "DealInputError";
		this.field = field;
	}
}

export type DateInput = Date | string | number;

export interface CreateDealInput {
	affiliateUrl?: string;
	campaignId: string;
	category?: string;
	code?: string;
	/** ISO 3166 alpha-2 codes or "WW"; case and order do not matter. */
	countries: string[];
	dealUrl: string;
	discountPercent?: number;
	endsAt: DateInput;
	entryId?: string;
	/** Only an admin sets a paid position here; others always get "none". */
	featured?: DealFeaturedTier;
	headline: string;
	kind: DealKind;
	merchantName: string;
	merchantUrl: string;
	sourcePageUrl?: string;
	sponsorshipId?: string;
	startsAt: DateInput;
	/** Only an admin picks the status; every other deal starts as a draft. */
	status?: DealStatus;
}

export interface CreateDealOptions {
	/** The time the deal is created at (tests pass a fixed one). */
	now?: Date;
	/** The account of the member that proposed it, for source "member". */
	proposedBy?: string;
	source: DealSource;
}

/** The fields createDeal writes, after checks and normalization. */
export interface DealDocumentFields {
	affiliateUrl?: string;
	campaignId: string;
	category?: string;
	clicks: number;
	code?: string;
	countries: string[];
	dealUrl: string;
	discountPercent?: number;
	endsAt: Date;
	entryId?: string;
	featured: DealFeaturedTier;
	headline: string;
	kind: DealKind;
	merchantName: string;
	merchantUrl: string;
	proposedBy?: string;
	publishedAt?: Date;
	source: DealSource;
	sourcePageUrl?: string;
	sponsorshipId?: string;
	startsAt: Date;
	status: DealStatus;
}

export interface CreateDealResult {
	/** False when a deal with the same link was already in the campaign. */
	created: boolean;
	id: string;
	/** True when that existing deal was rejected by an admin before. */
	rejected: boolean;
	status: DealStatus;
}

/**
 * Upper case, no duplicates, and "WW" alone when the deal is worldwide
 * (a worldwide deal tagged with more countries says nothing more).
 */
export function normalizeDealCountries(countries: readonly string[]): string[] {
	const codes = [
		...new Set(countries.map((code) => code.trim().toUpperCase())),
	].filter(Boolean);
	if (codes.length === 0) {
		throw new DealInputError(
			"countries",
			'Pick at least one country, or "WW" for worldwide'
		);
	}
	for (const code of codes) {
		if (!DEAL_COUNTRY_PATTERN.test(code)) {
			throw new DealInputError(
				"countries",
				`"${code}" is not a two-letter country code`
			);
		}
	}
	return codes.includes(WORLDWIDE) ? [WORLDWIDE] : codes;
}

/** The default invite and reminder times of a campaign that starts then. */
export function campaignSchedule(startsAt: Date): {
	inviteAt: Date;
	reminderAt: Date;
} {
	const start = startsAt.getTime();
	return {
		inviteAt: new Date(start - CAMPAIGN_INVITE_DAYS_BEFORE * DAY_MS),
		reminderAt: new Date(start - CAMPAIGN_REMINDER_DAYS_BEFORE * DAY_MS),
	};
}

function toDate(field: string, value: DateInput): Date {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) {
		throw new DealInputError(field, `${field} is not a valid date`);
	}
	return date;
}

function webUrl(field: string, value: string): string {
	const url = value.trim();
	if (
		url.length > MAX_URL_LENGTH ||
		!URL.canParse(url) ||
		!["http:", "https:"].includes(new URL(url).protocol)
	) {
		throw new DealInputError(field, `${field} must be an http or https link`);
	}
	return url;
}

function optionalWebUrl(field: string, value?: string): string | undefined {
	return value?.trim() ? webUrl(field, value) : undefined;
}

function requiredText(field: string, value: string, max: number): string {
	const text = value.trim();
	if (!text) {
		throw new DealInputError(field, `${field} is required`);
	}
	if (text.length > max) {
		throw new DealInputError(field, `${field} is longer than ${max}`);
	}
	return text;
}

function optionalText(
	field: string,
	value: string | undefined,
	max: number
): string | undefined {
	return value?.trim() ? requiredText(field, value, max) : undefined;
}

/** The slug to store, also when the input is a name ("Developer Tools"). */
function dealCategory(value: string | undefined): string | undefined {
	const text = optionalText("category", value, MAX_TEXT_LENGTH);
	return text ? dealCategorySlug(text) : undefined;
}

function objectId(field: string, value: string): string {
	if (!isObjectId(value)) {
		throw new DealInputError(field, `${field} is not a valid id`);
	}
	return value;
}

function discount(value?: number): number | undefined {
	if (value === undefined) {
		return;
	}
	if (!Number.isFinite(value) || value <= 0 || value > MAX_DISCOUNT_PERCENT) {
		throw new DealInputError(
			"discountPercent",
			"discountPercent must be above 0 and at most 100"
		);
	}
	return value;
}

function oneOf<T extends string>(
	field: string,
	value: string,
	allowed: readonly T[]
): T {
	if (!(allowed as readonly string[]).includes(value)) {
		throw new DealInputError(field, `${field} "${value}" is not allowed`);
	}
	return value as T;
}

/** Every deal that is not an admin's waits in draft for one to check it. */
export function initialDealStatus(
	source: DealSource,
	requested?: DealStatus
): DealStatus {
	if (source !== "admin" || requested === undefined) {
		return "draft";
	}
	return oneOf("status", requested, DEAL_STATUSES);
}

function dealWindow(input: CreateDealInput): { endsAt: Date; startsAt: Date } {
	const startsAt = toDate("startsAt", input.startsAt);
	const endsAt = toDate("endsAt", input.endsAt);
	if (endsAt.getTime() <= startsAt.getTime()) {
		throw new DealInputError("endsAt", "endsAt must be after startsAt");
	}
	return { startsAt, endsAt };
}

function stripUndefined<T extends object>(value: T): T {
	return Object.fromEntries(
		Object.entries(value).filter(([, field]) => field !== undefined)
	) as T;
}

/**
 * Checks and normalizes a deal input into the fields to store. Throws a
 * DealInputError for the first field that is wrong. Pure, so the form and
 * the scraper can check an input before they write anything.
 */
export function buildDealDocument(
	input: CreateDealInput,
	{ source, proposedBy, now = new Date() }: CreateDealOptions
): DealDocumentFields {
	const status = initialDealStatus(source, input.status);
	const isAdmin = source === "admin";
	const featured =
		isAdmin && input.featured
			? oneOf("featured", input.featured, DEAL_FEATURED_TIERS)
			: "none";
	return stripUndefined({
		campaignId: objectId("campaignId", input.campaignId),
		entryId: input.entryId ? objectId("entryId", input.entryId) : undefined,
		merchantName: requiredText(
			"merchantName",
			input.merchantName,
			MAX_TEXT_LENGTH
		),
		merchantUrl: webUrl("merchantUrl", input.merchantUrl),
		kind: oneOf("kind", input.kind, DEAL_KINDS),
		category: dealCategory(input.category),
		countries: normalizeDealCountries(input.countries),
		headline: requiredText("headline", input.headline, MAX_TEXT_LENGTH),
		discountPercent: discount(input.discountPercent),
		code: optionalText("code", input.code, MAX_CODE_LENGTH),
		dealUrl: webUrl("dealUrl", input.dealUrl),
		affiliateUrl: optionalWebUrl("affiliateUrl", input.affiliateUrl),
		sourcePageUrl: optionalWebUrl("sourcePageUrl", input.sourcePageUrl),
		...dealWindow(input),
		source,
		proposedBy: source === "member" ? proposedBy : undefined,
		status,
		publishedAt: status === "published" ? now : undefined,
		featured,
		sponsorshipId:
			isAdmin && input.sponsorshipId
				? objectId("sponsorshipId", input.sponsorshipId)
				: undefined,
		clicks: 0,
	});
}

interface StoredDeal {
	_id: unknown;
	rejectedAt?: Date | null;
	status: DealStatus;
}

interface StoredCampaign {
	_id: unknown;
	kinds?: DealKind[];
}

/** The campaign must exist and take deals of that kind. */
async function assertCampaignTakes(
	campaignId: string,
	kind: DealKind
): Promise<void> {
	const campaign = (await Campaign.findById(campaignId)
		.select("kinds")
		.lean()) as StoredCampaign | null;
	if (!campaign) {
		throw new DealInputError("campaignId", "The campaign does not exist");
	}
	const kinds = campaign.kinds ?? [];
	if (kinds.length > 0 && !kinds.includes(kind)) {
		throw new DealInputError(
			"kind",
			`The campaign does not take ${kind} deals`
		);
	}
}

/**
 * Stores a new deal. When the campaign already has a deal with the same
 * link, nothing changes and that deal comes back with created false, so the
 * scraper can run again and again and a rejected deal stays rejected.
 * The caller connects to Mongo first.
 */
export async function createDeal(
	input: CreateDealInput,
	options: CreateDealOptions
): Promise<CreateDealResult> {
	const fields = buildDealDocument(input, options);
	await assertCampaignTakes(fields.campaignId, fields.kind);
	try {
		const deal = (await Deal.create(fields)) as StoredDeal;
		return {
			created: true,
			id: String(deal._id),
			rejected: false,
			status: deal.status,
		};
	} catch (error) {
		if (!isDuplicateKeyError(error)) {
			throw error;
		}
		const existing = (await Deal.findOne({
			campaignId: fields.campaignId,
			dealUrl: fields.dealUrl,
		})
			.select("status rejectedAt")
			.lean()) as StoredDeal | null;
		if (!existing) {
			throw error;
		}
		return {
			created: false,
			id: String(existing._id),
			rejected: Boolean(existing.rejectedAt),
			status: existing.status,
		};
	}
}
