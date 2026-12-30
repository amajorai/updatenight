/**
 * Admin routes for deals campaigns and deals, mounted under /api/admin by
 * admin.ts behind its admin guard. The router also carries the same guard
 * itself, so it never answers without it.
 */
import { zValidator } from "@hono/zod-validator";
import {
	DEAL_KINDS,
	DEAL_STATUSES,
	type DealKind,
} from "@updatenight/types/deals";
import { Hono } from "hono";
import { z } from "zod";
import { requireRoleMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { adminDealsCampaigns } from "./admin-deals-campaigns.ts";
import {
	type DealPatchPlan,
	dealCreate,
	dealPatch,
	planDealPatch,
	type StoredDealForPatch,
} from "./admin-deals-edits.ts";
import { adminDealsMerchantContacts } from "./admin-deals-merchant-contacts.ts";
import {
	ADMIN_PAGE_MAX,
	inputError,
	isDuplicateKey,
	literal,
	OBJECT_ID,
	type Row,
	withStringIds,
} from "./admin-deals-shared.ts";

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

// The sub-routers are mounted at "/" after the guard above, in the original
// order of registration: campaigns, deals, merchant contacts.
adminDeals.route("/", adminDealsCampaigns);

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

adminDeals.route("/", adminDealsMerchantContacts);

export { campaignDatesError } from "./admin-deals-campaigns.ts";
export type { DealPatchPlan, StoredDealForPatch } from "./admin-deals-edits.ts";
export { planDealPatch } from "./admin-deals-edits.ts";
export { merchantContactFilter } from "./admin-deals-merchant-contacts.ts";
export { adminDeals };
