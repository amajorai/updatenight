/**
 * Admin routes for deals campaigns and deals, mounted under /api/admin by
 * admin.ts behind its admin guard. The router also carries the same guard
 * itself, so it never answers without it.
 */
import { zValidator } from "@hono/zod-validator";
import type { CreateDealInput } from "@updatenight/db";
import {
	CAMPAIGN_STATUSES,
	DEAL_FEATURED_TIERS,
	DEAL_KINDS,
	DEAL_STATUSES,
	type DealKind,
	type DealStatus,
} from "@updatenight/types/deals";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { requireRoleMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const adminDeals = new Hono<AppEnv>();
// Scoped to its own paths, so mounting it at the admin root guards nothing
// twice that is not its own.
for (const path of [
	"/campaigns",
	"/campaigns/*",
	"/deals",
	"/deals/*",
	"/merchant-contacts",
	"/merchant-contacts/*",
]) {
	adminDeals.use(path, requireRoleMiddleware("admin"));
}

const DUPLICATE_KEY = 11_000;
const OBJECT_ID = /^[a-fA-F0-9]{24}$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ADMIN_PAGE_MAX = 200;

type Row = Record<string, unknown> & { _id: unknown };

function withStringIds(row: Row): Row {
	const out: Row = { ...row, _id: String(row._id) };
	for (const field of ["campaignId", "entryId", "sponsorshipId"]) {
		if (row[field] !== undefined && row[field] !== null) {
			out[field] = String(row[field]);
		}
	}
	return out;
}

function isDuplicateKey(error: unknown): boolean {
	return (error as { code?: number } | null)?.code === DUPLICATE_KEY;
}

/** A DealInputError from the db package becomes a 400 naming the field. */
async function inputError(c: Context<AppEnv>, error: unknown) {
	const { DealInputError } = await import("@updatenight/db");
	if (error instanceof DealInputError) {
		return c.json({ error: error.message, field: error.field }, 400);
	}
	throw error;
}

// ---------- Campaigns ----------

const campaignFields = {
	slug: z.string().trim().min(1).max(80).regex(SLUG),
	name: z.string().trim().min(1).max(200),
	description: z.string().trim().max(2000).optional(),
	startsAt: z.coerce.date(),
	endsAt: z.coerce.date(),
	countries: z.array(z.string().max(8)).min(1).max(250),
	kinds: z.array(z.enum(DEAL_KINDS)).min(1),
	inviteAt: z.coerce.date().optional(),
	reminderAt: z.coerce.date().optional(),
	status: z.enum(CAMPAIGN_STATUSES).optional(),
};
const campaignCreate = z.object(campaignFields);
const campaignPatch = z
	.object(campaignFields)
	.partial()
	.refine((value) => Object.keys(value).length > 0, "Nothing to change");

/** endsAt after startsAt, and invite and reminder before the start. */
export function campaignDatesError(campaign: {
	endsAt: Date;
	inviteAt: Date;
	reminderAt: Date;
	startsAt: Date;
}): string | undefined {
	if (campaign.endsAt.getTime() <= campaign.startsAt.getTime()) {
		return "endsAt must be after startsAt";
	}
	if (campaign.inviteAt.getTime() > campaign.startsAt.getTime()) {
		return "inviteAt must not be after startsAt";
	}
	if (campaign.reminderAt.getTime() > campaign.startsAt.getTime()) {
		return "reminderAt must not be after startsAt";
	}
	return;
}

adminDeals.get("/campaigns", async (c) => {
	const { Campaign } = await import("@updatenight/db");
	const rows = (await Campaign.find({}).sort({ startsAt: -1 }).lean()) as Row[];
	return c.json({ campaigns: rows.map(withStringIds) });
});

adminDeals.post("/campaigns", zValidator("json", campaignCreate), async (c) => {
	const body = c.req.valid("json");
	const { Campaign, campaignSchedule, normalizeDealCountries } = await import(
		"@updatenight/db"
	);
	let countries: string[];
	try {
		countries = normalizeDealCountries(body.countries);
	} catch (error) {
		return inputError(c, error);
	}
	const schedule = campaignSchedule(body.startsAt);
	const doc = {
		...body,
		countries,
		kinds: [...new Set(body.kinds)],
		inviteAt: body.inviteAt ?? schedule.inviteAt,
		reminderAt: body.reminderAt ?? schedule.reminderAt,
		status: body.status ?? "upcoming",
	};
	const datesError = campaignDatesError(doc);
	if (datesError) {
		return c.json({ error: datesError }, 400);
	}
	try {
		const created = await Campaign.create(doc);
		return c.json(
			{ campaign: withStringIds(created.toObject() as unknown as Row) },
			201
		);
	} catch (error) {
		if (isDuplicateKey(error)) {
			return c.json({ error: "A campaign with that slug exists" }, 409);
		}
		throw error;
	}
});

adminDeals.patch(
	"/campaigns/:id{[a-fA-F0-9]{24}}",
	zValidator("json", campaignPatch),
	async (c) => {
		const body = c.req.valid("json");
		const { Campaign, normalizeDealCountries } = await import(
			"@updatenight/db"
		);
		const current = (await Campaign.findById(c.req.param("id")).lean()) as
			| (Row & {
					endsAt: Date;
					inviteAt: Date;
					reminderAt: Date;
					startsAt: Date;
			  })
			| null;
		if (!current) {
			return c.json({ error: "Campaign not found" }, 404);
		}
		const set: Record<string, unknown> = { ...body };
		if (body.countries) {
			try {
				set.countries = normalizeDealCountries(body.countries);
			} catch (error) {
				return inputError(c, error);
			}
		}
		if (body.kinds) {
			set.kinds = [...new Set(body.kinds)];
		}
		const datesError = campaignDatesError({
			startsAt: body.startsAt ?? current.startsAt,
			endsAt: body.endsAt ?? current.endsAt,
			inviteAt: body.inviteAt ?? current.inviteAt,
			reminderAt: body.reminderAt ?? current.reminderAt,
		});
		if (datesError) {
			return c.json({ error: datesError }, 400);
		}
		try {
			const updated = (await Campaign.findByIdAndUpdate(
				current._id,
				{ $set: set },
				{ new: true, runValidators: true }
			).lean()) as Row | null;
			if (!updated) {
				return c.json({ error: "Campaign not found" }, 404);
			}
			return c.json({ campaign: withStringIds(updated) });
		} catch (error) {
			if (isDuplicateKey(error)) {
				return c.json({ error: "A campaign with that slug exists" }, 409);
			}
			throw error;
		}
	}
);

// ---------- Deals ----------

const dealListQuery = z.object({
	status: z.enum(DEAL_STATUSES).optional(),
	// A campaign slug or id.
	campaign: z.string().trim().max(100).optional(),
	kind: z.enum(DEAL_KINDS).optional(),
	q: z.string().trim().max(200).optional(),
	page: z.coerce.number().int().min(1).max(10_000).default(1),
	limit: z.coerce.number().int().min(1).max(ADMIN_PAGE_MAX).default(50),
});

/** Escapes a text so a regex matches it literally. */
function literal(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

adminDeals.get("/deals", zValidator("query", dealListQuery), async (c) => {
	const query = c.req.valid("query");
	const { Campaign, Deal } = await import("@updatenight/db");
	const filter: Record<string, unknown> = {};
	if (query.status) {
		filter.status = query.status;
	}
	if (query.kind) {
		filter.kind = query.kind;
	}
	if (query.campaign) {
		const campaign = (await Campaign.findOne(
			OBJECT_ID.test(query.campaign)
				? { _id: query.campaign }
				: { slug: query.campaign }
		)
			.select("_id")
			.lean()) as Row | null;
		if (!campaign) {
			return c.json({ error: "Campaign not found" }, 404);
		}
		filter.campaignId = campaign._id;
	}
	if (query.q) {
		const pattern = { $regex: literal(query.q), $options: "i" };
		filter.$or = [
			{ merchantName: pattern },
			{ headline: pattern },
			{ merchantUrl: pattern },
		];
	}
	const skip = (query.page - 1) * query.limit;
	const [rows, total] = await Promise.all([
		Deal.find(filter)
			.sort({ createdAt: -1, _id: -1 })
			.skip(skip)
			.limit(query.limit)
			.lean() as Promise<Row[]>,
		Deal.countDocuments(filter),
	]);
	return c.json({
		deals: rows.map(withStringIds),
		total,
		page: query.page,
		limit: query.limit,
	});
});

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

const dealCreate = z.object({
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

const dealPatch = z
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

adminDeals.get("/deals/:id{[a-fA-F0-9]{24}}", async (c) => {
	const { Deal } = await import("@updatenight/db");
	const deal = (await Deal.findById(c.req.param("id")).lean()) as Row | null;
	if (!deal) {
		return c.json({ error: "Deal not found" }, 404);
	}
	return c.json({ deal: withStringIds(deal) });
});

adminDeals.post("/deals", zValidator("json", dealCreate), async (c) => {
	const body = c.req.valid("json");
	const { createDeal } = await import("@updatenight/db");
	try {
		const result = await createDeal(body, { source: "admin" });
		return c.json(result, result.created ? 201 : 200);
	} catch (error) {
		return inputError(c, error);
	}
});

adminDeals.patch(
	"/deals/:id{[a-fA-F0-9]{24}}",
	zValidator("json", dealPatch),
	async (c) => {
		const patch = c.req.valid("json");
		const { buildDealDocument, Campaign, Deal } = await import(
			"@updatenight/db"
		);
		const current = (await Deal.findById(
			c.req.param("id")
		).lean()) as StoredDealForPatch | null;
		if (!current) {
			return c.json({ error: "Deal not found" }, 404);
		}
		let plan: DealPatchPlan;
		try {
			plan = planDealPatch(
				current,
				patch,
				new Date(),
				buildDealDocument as never
			);
		} catch (error) {
			return inputError(c, error);
		}
		if ("error" in plan) {
			return c.json({ error: plan.error }, 400);
		}
		if (patch.kind && patch.kind !== current.kind) {
			const campaign = (await Campaign.findById(current.campaignId)
				.select("kinds")
				.lean()) as { kinds?: DealKind[] } | null;
			const kinds = campaign?.kinds ?? [];
			if (kinds.length > 0 && !kinds.includes(patch.kind)) {
				return c.json(
					{
						error: `The campaign does not take ${patch.kind} deals`,
						field: "kind",
					},
					400
				);
			}
		}
		const update: Record<string, unknown> = {};
		if (Object.keys(plan.$set).length > 0) {
			update.$set = plan.$set;
		}
		if (Object.keys(plan.$unset).length > 0) {
			update.$unset = plan.$unset;
		}
		try {
			const updated = (await Deal.findByIdAndUpdate(current._id, update, {
				new: true,
				runValidators: true,
			}).lean()) as Row | null;
			if (!updated) {
				return c.json({ error: "Deal not found" }, 404);
			}
			return c.json({ deal: withStringIds(updated) });
		} catch (error) {
			if (isDuplicateKey(error)) {
				return c.json(
					{ error: "The campaign already has a deal with that link" },
					409
				);
			}
			throw error;
		}
	}
);

// ---------- Merchant contacts ----------

const contactListQuery = z.object({
	q: z.string().trim().max(200).optional(),
	optedOut: z.enum(["true", "false"]).optional(),
	bounced: z.enum(["true", "false"]).optional(),
	complained: z.enum(["true", "false"]).optional(),
	page: z.coerce.number().int().min(1).max(10_000).default(1),
	limit: z.coerce.number().int().min(1).max(ADMIN_PAGE_MAX).default(50),
});

/** A contact for the admin list: the three stop flags always present. */
function contactOut(row: Row): Row {
	return {
		...row,
		_id: String(row._id),
		optedOut: row.optedOut === true,
		bounced: row.bounced === true,
		complained: row.complained === true,
		invitedCampaignIds: ((row.invitedCampaignIds as unknown[]) ?? []).map(
			String
		),
	};
}

/** The list filter for merchant contacts; text matches literally. */
export function merchantContactFilter(
	query: z.infer<typeof contactListQuery>
): Record<string, unknown> {
	const filter: Record<string, unknown> = {};
	if (query.optedOut) {
		filter.optedOut = query.optedOut === "true";
	}
	if (query.bounced) {
		filter.bounced = query.bounced === "true";
	}
	if (query.complained) {
		// complained is optional on the model: "false" also matches a contact
		// that never had the field.
		filter.complained = query.complained === "true" ? true : { $ne: true };
	}
	if (query.q) {
		const pattern = { $regex: literal(query.q), $options: "i" };
		filter.$or = [
			{ merchantName: pattern },
			{ merchantUrl: pattern },
			{ email: pattern },
		];
	}
	return filter;
}

adminDeals.get(
	"/merchant-contacts",
	zValidator("query", contactListQuery),
	async (c) => {
		const query = c.req.valid("query");
		const { MerchantContact } = await import("@updatenight/db");
		const filter = merchantContactFilter(query);
		const [rows, total] = await Promise.all([
			MerchantContact.find(filter)
				.sort({ createdAt: -1, _id: -1 })
				.skip((query.page - 1) * query.limit)
				.limit(query.limit)
				.lean() as Promise<Row[]>,
			MerchantContact.countDocuments(filter),
		]);
		return c.json({
			contacts: rows.map(contactOut),
			total,
			page: query.page,
			limit: query.limit,
		});
	}
);

// An admin can only opt a contact out (honoured at once, kept forever);
// opting back in is the merchant's own choice, never an admin's.
const contactPatch = z.object({ optedOut: z.literal(true) }).strict();

adminDeals.patch(
	"/merchant-contacts/:id{[a-fA-F0-9]{24}}",
	zValidator("json", contactPatch),
	async (c) => {
		const { MerchantContact } = await import("@updatenight/db");
		const id = c.req.param("id");
		// The first opt-out time stays when it is sent again.
		await MerchantContact.updateOne(
			{ _id: id, optedOut: { $ne: true } },
			{ $set: { optedOut: true, optedOutAt: new Date() } }
		);
		const contact = (await MerchantContact.findById(id).lean()) as Row | null;
		if (!contact) {
			return c.json({ error: "Contact not found" }, 404);
		}
		return c.json({ contact: contactOut(contact) });
	}
);

export { adminDeals };
