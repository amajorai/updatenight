/**
 * Admin routes for deals campaigns. Mounted by admin-deals.ts, whose guard
 * covers them.
 */
import { zValidator } from "@hono/zod-validator";
import { CAMPAIGN_STATUSES, DEAL_KINDS } from "@updatenight/types/deals";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types.ts";
import {
	inputError,
	isDuplicateKey,
	type Row,
	withStringIds,
} from "./admin-deals-shared.ts";

const adminDealsCampaigns = new Hono<AppEnv>();

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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

adminDealsCampaigns.get("/campaigns", async (c) => {
	const { Campaign } = await import("@updatenight/db");
	const rows = (await Campaign.find({}).sort({ startsAt: -1 }).lean()) as Row[];
	return c.json({ campaigns: rows.map(withStringIds) });
});

adminDealsCampaigns.post(
	"/campaigns",
	zValidator("json", campaignCreate),
	async (c) => {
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
	}
);

adminDealsCampaigns.patch(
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

export { adminDealsCampaigns };
