import { randomUUID } from "node:crypto";
import type { SponsorshipSlot } from "@updatenight/config";
import { SPONSORSHIP_TIERS } from "@updatenight/config";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

const sponsorships = new Hono<AppEnv>();

sponsorships.get("/slots", async (c) => {
	const { Sponsorship } = await import("@updatenight/db");
	const now = new Date();

	const results = await Promise.all(
		(Object.keys(SPONSORSHIP_TIERS) as SponsorshipSlot[]).map(async (slot) => {
			const tier = SPONSORSHIP_TIERS[slot];
			const activeCount = await Sponsorship.countDocuments({
				slot,
				status: "active",
				endsAt: { $gt: now },
			});
			const maxSlots = tier.maxSlots;
			return [
				slot,
				{
					maxSlots,
					activeCount,
					available: maxSlots === null ? true : activeCount < maxSlots,
				},
			] as const;
		})
	);

	return c.json(Object.fromEntries(results));
});

sponsorships.post("/checkout", async (c) => {
	const body = (await c.req.json()) as { slot: SponsorshipSlot };
	const { slot } = body;

	if (!(slot && slot in SPONSORSHIP_TIERS)) {
		return c.json({ error: "Invalid slot" }, 400);
	}

	const tier = SPONSORSHIP_TIERS[slot];
	const { Sponsorship } = await import("@updatenight/db");
	const now = new Date();

	if (tier.maxSlots !== null) {
		const activeCount = await Sponsorship.countDocuments({
			slot,
			status: "active",
			endsAt: { $gt: now },
		});
		if (activeCount >= tier.maxSlots) {
			return c.json({ error: "No slots available for this tier" }, 409);
		}
	}

	const onboardToken = randomUUID();
	await Sponsorship.create({ slot, status: "pending", onboardToken });

	const corsOrigin = process.env.CORS_ORIGIN ?? "";
	const successUrl = `${corsOrigin}/sponsorships/onboard?token=${onboardToken}`;

	try {
		const { createSponsorshipCheckout } = await import("@updatenight/payments");
		const result = await createSponsorshipCheckout(
			slot,
			onboardToken,
			successUrl
		);
		return c.json(result);
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : "Checkout failed" },
			400
		);
	}
});

sponsorships.post("/onboard", async (c) => {
	const body = (await c.req.json()) as {
		token: string;
		companyName?: string;
		websiteUrl?: string;
		logoUrl?: string;
		ctaText?: string;
		ctaUrl?: string;
		adCopy?: string;
		entryId?: string;
	};

	const { token, ...fields } = body;

	if (!token) {
		return c.json({ error: "Missing token" }, 400);
	}

	const { Sponsorship } = await import("@updatenight/db");
	const sponsorship = await Sponsorship.findOne({ onboardToken: token });

	if (!sponsorship) {
		return c.json({ error: "Invalid token" }, 404);
	}

	const update: Record<string, unknown> = {};
	if (fields.companyName !== undefined) {
		update.companyName = fields.companyName;
	}
	if (fields.websiteUrl !== undefined) {
		update.websiteUrl = fields.websiteUrl;
	}
	if (fields.logoUrl !== undefined) {
		update.logoUrl = fields.logoUrl;
	}
	if (fields.ctaText !== undefined) {
		update.ctaText = fields.ctaText;
	}
	if (fields.ctaUrl !== undefined) {
		update.ctaUrl = fields.ctaUrl;
	}
	if (fields.adCopy !== undefined) {
		update.adCopy = fields.adCopy;
	}
	if (fields.entryId !== undefined) {
		update.entryId = fields.entryId;
	}

	await Sponsorship.findOneAndUpdate({ onboardToken: token }, update);

	return c.json({ ok: true });
});

sponsorships.get("/active", async (c) => {
	const { Sponsorship } = await import("@updatenight/db");
	const now = new Date();

	const active = await Sponsorship.find(
		{ status: "active", endsAt: { $gt: now } },
		{
			slot: 1,
			companyName: 1,
			websiteUrl: 1,
			logoUrl: 1,
			ctaText: 1,
			ctaUrl: 1,
			adCopy: 1,
			entryId: 1,
			startsAt: 1,
			endsAt: 1,
		}
	).lean();

	return c.json(active);
});

export { sponsorships };
