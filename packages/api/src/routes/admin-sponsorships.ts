// The sponsorships: list, link the tool of one, and approve or cancel many at
// once.
// Mounted in admin.ts, behind its guard: admins only.

import { zValidator } from "@hono/zod-validator";
import { needsEntry } from "@updatenight/config/sponsor-plans";
import { Hono } from "hono";
import { z } from "zod";
import { entryIdSchema } from "../lib/public-writes.ts";
import {
	entryLink,
	type SponsoredPlace,
	syncLinkedEntries,
} from "../lib/sponsor-entry-link.ts";
import type { AppEnv } from "../types.ts";

// After an admin changed sponsorships by hand, the sponsor fields of their
// entries follow from what runs now.
async function syncSponsoredEntriesOf(ids: string[]): Promise<void> {
	const { Sponsorship } = await import("@updatenight/db");
	const { syncSponsoredEntry } = await import(
		"@updatenight/payments/sponsored-entries"
	);
	const rows = (await Sponsorship.find(
		{ _id: { $in: ids } },
		{ entryId: 1 }
	).lean()) as { entryId?: unknown }[];
	const entryIds = new Set(
		rows.filter((row) => row.entryId).map((row) => String(row.entryId))
	);
	for (const entryId of entryIds) {
		await syncSponsoredEntry(entryId);
	}
}

/** Why some of the chosen placements were not started again. */
function notApproved(count: number, chosen: number): string {
	const why = "A placement starts on its own when the sponsor pays.";
	return chosen === 1
		? `This sponsorship has no paid time left, so it was not approved. ${why}`
		: `${count} of ${chosen} sponsorships have no paid time left and were not approved. ${why}`;
}

/** The names of the linked entries, by id. */
async function entryNames(
	rows: { entryId?: unknown }[]
): Promise<Map<string, string>> {
	const ids = rows.flatMap(({ entryId }) => (entryId ? [entryId] : []));
	if (ids.length === 0) {
		return new Map();
	}
	const { Entry } = await import("@updatenight/db");
	const entries = (await Entry.find(
		{ _id: { $in: ids } },
		{ name: 1 }
	).lean()) as { _id: unknown; name: string }[];
	return new Map(entries.map(({ _id, name }) => [String(_id), name]));
}

const ENDED = new Set(["canceled", "expired"]);

const admin = new Hono<AppEnv>();

admin.get("/sponsorships", async (c) => {
	const { Sponsorship } = await import("@updatenight/db");
	const sponsorships = (await Sponsorship.find({})
		.sort({ createdAt: -1 })
		.lean()) as { entryId?: unknown }[];
	const names = await entryNames(sponsorships);
	return c.json(
		sponsorships.map((row) => {
			const entryName = names.get(String(row.entryId));
			return entryName ? { ...row, entryName } : row;
		})
	);
});

// For a sponsor who paid and did not pick a tool, or picked the wrong one.
admin.put(
	"/sponsorships/:id/entry",
	zValidator("param", z.object({ id: entryIdSchema })),
	zValidator("json", z.object({ entryId: entryIdSchema })),
	async (c) => {
		const { Sponsorship } = await import("@updatenight/db");
		const { id } = c.req.valid("param");
		const { entryId } = c.req.valid("json");
		const place = (await Sponsorship.findById(id, {
			entryId: 1,
			kind: 1,
			slot: 1,
			status: 1,
		}).lean()) as (SponsoredPlace & { status?: string }) | null;
		if (!place) {
			return c.json({ error: "Sponsorship not found" }, 404);
		}
		if (!needsEntry(place.slot)) {
			return c.json({ error: "This placement shows no tool." }, 400);
		}
		if (place.status && ENDED.has(place.status)) {
			return c.json({ error: "This sponsorship has ended." }, 409);
		}
		const link = await entryLink(place, entryId);
		if ("error" in link) {
			return c.json({ error: link.error }, link.status);
		}
		await Sponsorship.updateOne({ _id: id }, { $set: link.update });
		await syncLinkedEntries(place.entryId, entryId);
		return c.json({ ok: true });
	}
);

admin.post(
	"/sponsorships/bulk-approve",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Sponsorship } = await import("@updatenight/db");
		const ids = [...new Set(c.req.valid("json").ids)];
		// Only what is paid until a later day can run: a checkout nobody paid
		// has no end, and an ended placement shows nowhere.
		const paid = (await Sponsorship.find(
			{ _id: { $in: ids }, endsAt: { $gt: new Date() } },
			{ _id: 1 }
		).lean()) as { _id: unknown }[];
		const paidIds = paid.map((row) => String(row._id));
		if (paidIds.length > 0) {
			await Sponsorship.updateMany(
				{ _id: { $in: paidIds } },
				{ $set: { status: "active" }, $unset: { stoppedByAdmin: "" } }
			);
			await syncSponsoredEntriesOf(paidIds);
		}
		const left = ids.length - paidIds.length;
		return left > 0
			? c.json({ error: notApproved(left, ids.length) }, 409)
			: c.json({ ok: true });
	}
);

admin.post(
	"/sponsorships/bulk-cancel",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { cancelSponsorships } = await import(
			"@updatenight/payments/sponsorship-cancel"
		);
		const { ids } = c.req.valid("json");
		const failed = await cancelSponsorships(ids);
		if (failed > 0) {
			return c.json(
				{
					error:
						"The payment provider did not end every subscription. Those still marked active are still billed: cancel them again.",
				},
				502
			);
		}
		return c.json({ ok: true });
	}
);

export { admin as adminSponsorships };
