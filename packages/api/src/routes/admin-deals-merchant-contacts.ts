/**
 * Admin routes for the merchant contacts of the deal invites. Mounted by
 * admin-deals.ts, whose guard covers them.
 */
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types.ts";
import { ADMIN_PAGE_MAX, literal, type Row } from "./admin-deals-shared.ts";

const adminDealsMerchantContacts = new Hono<AppEnv>();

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

adminDealsMerchantContacts.get(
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

adminDealsMerchantContacts.patch(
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

export { adminDealsMerchantContacts };
