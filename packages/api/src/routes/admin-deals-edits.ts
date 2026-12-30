/**
 * The fields an admin may set on a deal, and what an edit or a review step
 * writes.
 */
import type { CreateDealInput } from "@updatenight/db";
import {
	DEAL_FEATURED_TIERS,
	DEAL_KINDS,
	DEAL_STATUSES,
	type DealKind,
	type DealStatus,
} from "@updatenight/types/deals";
import { z } from "zod";
import { OBJECT_ID } from "./admin-deals-shared.ts";

const dealEditable = {
	merchantName: z.string().max(300),
	merchantUrl: z.string().max(2048),
	kind: z.enum(DEAL_KINDS),
	category: z.string().max(300),
	countries: z.array(z.string().max(8)).min(1).max(250),
	headline: z.string().max(300),
	// null clears the discount.
	discountPercent: z.number().nullable(),
	code: z.string().max(64),
	dealUrl: z.string().max(2048),
	affiliateUrl: z.string().max(2048),
	entryId: z.string().max(24),
	startsAt: z.coerce.date(),
	endsAt: z.coerce.date(),
	featured: z.enum(DEAL_FEATURED_TIERS),
	sponsorshipId: z.string().max(24),
};

export const dealCreate = z.object({
	...dealEditable,
	campaignId: z.string().regex(OBJECT_ID),
	discountPercent: z.number().optional(),
	category: dealEditable.category.optional(),
	code: dealEditable.code.optional(),
	affiliateUrl: dealEditable.affiliateUrl.optional(),
	entryId: dealEditable.entryId.optional(),
	featured: dealEditable.featured.optional(),
	sponsorshipId: dealEditable.sponsorshipId.optional(),
	status: z.enum(DEAL_STATUSES).optional(),
});

export const dealPatch = z
	.object({
		...dealEditable,
		status: z.enum(DEAL_STATUSES),
		// Reject: the deal leaves review as draft or expired and is marked so
		// the scraper does not draft it again.
		reject: z.literal(true),
	})
	.partial()
	.refine((value) => Object.keys(value).length > 0, "Nothing to change");

type DealPatch = z.infer<typeof dealPatch>;

export interface StoredDealForPatch {
	_id: unknown;
	affiliateUrl?: string;
	campaignId: unknown;
	category?: string;
	code?: string;
	countries: string[];
	dealUrl: string;
	discountPercent?: number;
	endsAt: Date;
	entryId?: unknown;
	featured?: string;
	headline: string;
	kind: DealKind;
	merchantName: string;
	merchantUrl: string;
	publishedAt?: Date;
	rejectedAt?: Date;
	sponsorshipId?: unknown;
	startsAt: Date;
	status: DealStatus;
}

const EDIT_FIELDS = Object.keys(dealEditable) as (keyof typeof dealEditable)[];

function asOptionalString(value: unknown): string | undefined {
	return value === undefined || value === null ? undefined : String(value);
}

/** The stored deal as an admin createDeal input, for one re-check. */
function inputFromStored(current: StoredDealForPatch): CreateDealInput {
	return {
		affiliateUrl: current.affiliateUrl,
		campaignId: String(current.campaignId),
		category: current.category,
		code: current.code,
		countries: current.countries,
		dealUrl: current.dealUrl,
		discountPercent: current.discountPercent,
		endsAt: current.endsAt,
		entryId: asOptionalString(current.entryId),
		featured: current.featured as CreateDealInput["featured"],
		headline: current.headline,
		kind: current.kind,
		merchantName: current.merchantName,
		merchantUrl: current.merchantUrl,
		sponsorshipId: asOptionalString(current.sponsorshipId),
		startsAt: current.startsAt,
	};
}

export type DealPatchPlan =
	| { error: string; field?: string }
	| { $set: Record<string, unknown>; $unset: Record<string, ""> };

type BuildDealDocument = (
	input: CreateDealInput,
	options: { now?: Date; source: "admin" }
) => Record<string, unknown>;

/**
 * The edited fields checked by the same rules as createDeal, written into
 * $set, or into $unset when an optional field was emptied.
 */
function planDealEdits(
	current: StoredDealForPatch,
	patch: DealPatch,
	now: Date,
	buildDealDocument: BuildDealDocument,
	$set: Record<string, unknown>,
	$unset: Record<string, "">
): void {
	const edited = EDIT_FIELDS.filter((field) => patch[field] !== undefined);
	if (edited.length === 0) {
		return;
	}
	const merged: CreateDealInput = { ...inputFromStored(current) };
	for (const field of edited) {
		const value = patch[field];
		(merged as unknown as Record<string, unknown>)[field] =
			value === null ? undefined : value;
	}
	const checked = buildDealDocument(merged, { source: "admin", now });
	for (const field of edited) {
		if (checked[field] === undefined) {
			$unset[field] = "";
		} else {
			$set[field] = checked[field];
		}
	}
}

/**
 * What a PATCH writes: the edited fields checked by the same rules as
 * createDeal (an emptied optional field is removed), then the review step.
 * Publishing stamps publishedAt the first time and clears a rejection;
 * rejecting moves the deal to draft or expired (expired when no status is
 * given) and stamps rejectedAt; a deal cannot be published and rejected at
 * once.
 */
export function planDealPatch(
	current: StoredDealForPatch,
	patch: DealPatch,
	now: Date,
	buildDealDocument: BuildDealDocument
): DealPatchPlan {
	const $set: Record<string, unknown> = {};
	const $unset: Record<string, ""> = {};
	planDealEdits(current, patch, now, buildDealDocument, $set, $unset);
	if (patch.reject) {
		if (patch.status === "published") {
			return { error: "A deal cannot be published and rejected at once" };
		}
		$set.status = patch.status ?? "expired";
		$set.rejectedAt = now;
	} else if (patch.status) {
		$set.status = patch.status;
		if (patch.status === "published") {
			if (!current.publishedAt) {
				$set.publishedAt = now;
			}
			$unset.rejectedAt = "";
		}
	}
	return { $set, $unset };
}
