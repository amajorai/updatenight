// The sponsorships: list, and approve or cancel many at once.
// Mounted in admin.ts, behind its guard: admins only.

import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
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

const admin = new Hono<AppEnv>();

admin.get("/sponsorships", async (c) => {
	const { Sponsorship } = await import("@updatenight/db");
	const sponsorships = await Sponsorship.find({})
		.sort({ createdAt: -1 })
		.lean();
	return c.json(sponsorships);
});

admin.post(
	"/sponsorships/bulk-approve",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Sponsorship } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await Sponsorship.updateMany({ _id: { $in: ids } }, { status: "active" });
		await syncSponsoredEntriesOf(ids);
		return c.json({ ok: true });
	}
);

admin.post(
	"/sponsorships/bulk-cancel",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Sponsorship } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await Sponsorship.updateMany({ _id: { $in: ids } }, { status: "canceled" });
		await syncSponsoredEntriesOf(ids);
		return c.json({ ok: true });
	}
);

export { admin as adminSponsorships };
