import { createHash, randomUUID } from "node:crypto";
import type { SponsorshipSlot } from "@updatenight/config";
import { adsEnabled, isDealSlot, SPONSORSHIP_TIERS } from "@updatenight/config";
import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import { Hono } from "hono";
import { z } from "zod";
import {
	admitSponsorCheckout,
	entryIdSchema,
	PublicWriteLimitError,
	publicWriteIdentity,
} from "../lib/public-writes.ts";
import {
	notifySponsorOnboarded,
	type OnboardedSponsor,
} from "../lib/sponsor-notice.ts";
import type { AppEnv } from "../types.ts";
import { dealSlotCheckout } from "./deals-owner.ts";

const sponsorships = new Hono<AppEnv>();

const SLOTS = Object.keys(SPONSORSHIP_TIERS) as [
	SponsorshipSlot,
	...SponsorshipSlot[],
];

// Only the slot and, for a placement that is sold per kind, the kind are
// read. The product and the price are decided on the server.
const checkoutInput = z.object({
	slot: z.enum(SLOTS),
	kind: z.enum(CATALOG_ENTRY_KINDS).optional(),
});

const WEB_PROTOCOLS = new Set(["http:", "https:"]);
// Links a sponsor gives are shown to visitors, so only web addresses pass.
const webUrl = z
	.string()
	.trim()
	.max(2048)
	.url()
	.refine(
		(value) => URL.canParse(value) && WEB_PROTOCOLS.has(new URL(value).protocol)
	);

const onboardInput = z.object({
	token: z.string().min(1).max(200),
	companyName: z.string().trim().max(120).optional(),
	websiteUrl: webUrl.optional(),
	logoUrl: webUrl.optional(),
	ctaText: z.string().trim().max(60).optional(),
	ctaUrl: webUrl.optional(),
	adCopy: z.string().trim().max(500).optional(),
	entryId: entryIdSchema.optional(),
});

// A sponsorship that runs right now: paid and not past its end.
function running(slot: SponsorshipSlot, now: Date, kind?: string) {
	return {
		slot,
		status: "active",
		endsAt: { $gt: now },
		...(kind ? { kind } : {}),
	};
}

// How long a checkout keeps its place while the buyer pays.
const HOLD_MS = 30 * 60 * 1000;
// New with every start of the server and stored nowhere, so the code on a
// waiting row cannot be led back to an account or an address.
const HOLD_SALT = randomUUID();

function holderCode(identity: string): string {
	return createHash("sha256").update(`${HOLD_SALT}:${identity}`).digest("hex");
}

interface PlaceFields {
	heldBy?: string;
	kind?: string;
	slot: SponsorshipSlot;
}

// The places that are paid for now, and those that others hold while they pay.
// The buyer's own earlier try does not stand in their way.
async function countPlaces({ heldBy, kind, slot }: PlaceFields) {
	const { Sponsorship } = await import("@updatenight/db");
	const now = new Date();
	const [activeCount, heldCount] = await Promise.all([
		Sponsorship.countDocuments(running(slot, now, kind)),
		Sponsorship.countDocuments({
			slot,
			status: "pending",
			createdAt: { $gt: new Date(now.getTime() - HOLD_MS) },
			heldBy: { $exists: true, $ne: heldBy },
			...(kind ? { kind } : {}),
		}),
	]);
	return { activeCount, taken: activeCount + heldCount };
}

// Whether a place that was just stored is one too many: buyers who start at
// the same moment all find it free, so it is counted again after the write.
async function takenMeanwhile(fields: PlaceFields): Promise<boolean> {
	const { maxSlots } = SPONSORSHIP_TIERS[fields.slot];
	return maxSlots !== null && (await countPlaces(fields)).taken >= maxSlots;
}

// What a new checkout of this placement stores, or why nobody can buy it right
// now. Only a placement with a number of places holds one for its buyer.
async function takePlace(
	slot: SponsorshipSlot,
	kind: string | undefined,
	identity: string
): Promise<{ error: string } | { fields: PlaceFields }> {
	const { maxSlots } = SPONSORSHIP_TIERS[slot];
	const ofKind = kind ? { kind } : {};
	if (maxSlots === null) {
		return { fields: { slot, ...ofKind } };
	}
	const fields = { slot, ...ofKind, heldBy: holderCode(identity) };
	const { activeCount, taken } = await countPlaces(fields);
	if (activeCount >= maxSlots) {
		return { error: "No slots available for this tier" };
	}
	if (taken >= maxSlots) {
		return {
			error:
				"Somebody else is paying for the last place right now. Try again in half an hour.",
		};
	}
	return { fields };
}

sponsorships.get("/slots", async (c) => {
	const { Sponsorship } = await import("@updatenight/db");
	const now = new Date();

	const results = await Promise.all(
		SLOTS.map(async (slot) => {
			const tier = SPONSORSHIP_TIERS[slot];
			const maxSlots = tier.maxSlots;
			const activeCount = await Sponsorship.countDocuments(running(slot, now));
			const summary = {
				name: tier.name,
				hidden: tier.hidden,
				perKind: tier.perKind,
				maxSlots,
				activeCount,
				available:
					!tier.hidden && (maxSlots === null || activeCount < maxSlots),
			};
			if (!tier.perKind || maxSlots === null) {
				return [slot, summary] as const;
			}
			// Sold per kind of entry: each kind has its own slots.
			const byKind = Object.fromEntries(
				await Promise.all(
					CATALOG_ENTRY_KINDS.map(async (kind) => {
						const count = await Sponsorship.countDocuments(
							running(slot, now, kind)
						);
						return [
							kind,
							{ activeCount: count, available: count < maxSlots },
						] as const;
					})
				)
			);
			return [
				slot,
				{
					...summary,
					available:
						!tier.hidden &&
						Object.values(byKind).some((entry) => entry.available),
					byKind,
				},
			] as const;
		})
	);

	return c.json(Object.fromEntries(results));
});

sponsorships.post("/checkout", async (c) => {
	const raw = (await c.req.json().catch(() => null)) as {
		slot?: unknown;
	} | null;
	if (isDealSlot(raw?.slot)) {
		// The paid positions of a deal: sold to the merchant of a signed form
		// link, and only while their own switch is on.
		return dealSlotCheckout(c, raw);
	}
	if (!adsEnabled(process.env)) {
		// The plans are switched off: nothing new is sold. Paid sponsorships
		// keep running, and their onboarding form keeps working.
		return c.json({ error: "Advertising is not open" }, 404);
	}
	const input = checkoutInput.safeParse(raw);
	if (!input.success) {
		return c.json({ error: "Invalid slot" }, 400);
	}
	const { slot } = input.data;
	const tier = SPONSORSHIP_TIERS[slot];
	if (tier.hidden) {
		return c.json({ error: "This placement is not for sale." }, 400);
	}
	const kind = tier.perKind ? input.data.kind : undefined;
	if (tier.perKind && !kind) {
		return c.json(
			{ error: "Choose the kind of entry this placement is for." },
			400
		);
	}

	const user = c.get("user") as { id?: string } | null;
	const identity = publicWriteIdentity(c.req.raw.headers, user?.id);
	try {
		await admitSponsorCheckout(identity);
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return c.json({ error: error.message }, 429);
		}
		throw error;
	}

	const { Sponsorship } = await import("@updatenight/db");
	const place = await takePlace(slot, kind, identity);
	if ("error" in place) {
		return c.json(place, 409);
	}

	const onboardToken = randomUUID();
	await Sponsorship.create({
		...place.fields,
		status: "pending",
		onboardToken,
	});
	if (await takenMeanwhile(place.fields)) {
		await Sponsorship.deleteOne({ onboardToken, status: "pending" });
		return c.json(
			{
				error:
					"Somebody else started to pay for the last place at the same moment. Try again.",
			},
			409
		);
	}

	const corsOrigin = process.env.CORS_ORIGIN ?? "";
	const successUrl = `${corsOrigin}/sponsorships/onboard?token=${onboardToken}`;

	const {
		CheckoutNotAvailableError,
		CheckoutNotConfiguredError,
		createSponsorshipCheckout,
	} = await import("@updatenight/payments");
	try {
		return c.json(
			await createSponsorshipCheckout(slot, onboardToken, successUrl)
		);
	} catch (error) {
		// No checkout was started, so the row that waited for it goes again.
		await Sponsorship.deleteOne({ onboardToken, status: "pending" });
		if (error instanceof CheckoutNotConfiguredError) {
			return c.json(
				{
					error: "Checkout is not configured for this placement.",
					reason: "not_configured",
				},
				503
			);
		}
		if (error instanceof CheckoutNotAvailableError) {
			return c.json({ error: "This placement is not for sale." }, 400);
		}
		return c.json({ error: "Checkout failed" }, 502);
	}
});

type OnboardedSponsorship = OnboardedSponsor;

const NOTICE_FIELDS = [
	"adCopy",
	"buyerEmail",
	"companyName",
	"ctaText",
	"ctaUrl",
	"entryId",
	"kind",
	"logoUrl",
	"status",
	"websiteUrl",
] as const;

// The row as it is after the form: what it held, with what was just sent.
function afterUpdate(
	sponsorship: OnboardedSponsorship,
	update: Record<string, unknown>
): OnboardedSponsor {
	const merged: OnboardedSponsor = { slot: sponsorship.slot };
	for (const field of NOTICE_FIELDS) {
		const value = field in update ? update[field] : sponsorship[field];
		if (value !== undefined && value !== null) {
			Object.assign(merged, { [field]: value });
		}
	}
	return merged;
}

// A field the form left empty is the same as a field it did not send.
function withoutBlanks(raw: Record<string, unknown>): Record<string, unknown> {
	return Object.fromEntries(
		Object.entries(raw).filter(
			([, value]) => !(typeof value === "string" && value.trim() === "")
		)
	);
}

// Checks the entry a sponsor wants to link. Only a published entry can be
// sponsored, and a placement that is sold for one kind takes an entry of
// that kind.
async function entryLink(
	sponsorship: OnboardedSponsorship,
	entryId: string
): Promise<
	{ error: string; status: 400 | 404 } | { update: Record<string, unknown> }
> {
	const { Entry } = await import("@updatenight/db");
	const entry = (await Entry.findOne({ _id: entryId, status: "published" })
		.select("kind")
		.lean()) as { kind?: string } | null;
	if (!entry) {
		return { error: "Entry not found", status: 404 };
	}
	if (!SPONSORSHIP_TIERS[sponsorship.slot]?.perKind) {
		return { update: {} };
	}
	if (sponsorship.kind && entry.kind !== sponsorship.kind) {
		return {
			error: `This placement is for a ${sponsorship.kind} entry.`,
			status: 400,
		};
	}
	return { update: { kind: entry.kind } };
}

// The onboarding form of a sponsor. The token from the checkout is the only
// key, so it changes nothing but the texts, the links and the linked entry
// of that one sponsorship, and never its status, slot or dates.
sponsorships.post("/onboard", async (c) => {
	const raw = (await c.req.json().catch(() => null)) as {
		token?: unknown;
	} | null;
	if (!raw?.token) {
		return c.json({ error: "Missing token" }, 400);
	}
	const input = onboardInput.safeParse(withoutBlanks(raw));
	if (!input.success) {
		return c.json({ error: "Invalid sponsorship details" }, 400);
	}
	const { token, ...fields } = input.data;

	const { Sponsorship } = await import("@updatenight/db");
	const sponsorship = (await Sponsorship.findOne({
		onboardToken: token,
	})) as OnboardedSponsorship | null;

	// The key of a deal slot ties its payment to its row and opens nothing:
	// a deal slot is never set up, or linked to a catalog entry, from here.
	if (!sponsorship || isDealSlot(sponsorship.slot)) {
		return c.json({ error: "Invalid token" }, 404);
	}
	if (sponsorship.status === "canceled" || sponsorship.status === "expired") {
		return c.json({ error: "This sponsorship has ended." }, 409);
	}

	const update: Record<string, unknown> = Object.fromEntries(
		Object.entries(fields).filter(([, value]) => value !== undefined)
	);

	if (fields.entryId !== undefined) {
		const link = await entryLink(sponsorship, fields.entryId);
		if ("error" in link) {
			return c.json({ error: link.error }, link.status);
		}
		Object.assign(update, link.update);
	}

	await Sponsorship.findOneAndUpdate({ onboardToken: token }, update);

	if (fields.entryId !== undefined) {
		// The entry is usually chosen after the payment arrived, so its sponsor
		// fields are set here, and those of an entry it replaced are cleared.
		const { syncSponsoredEntry } = await import(
			"@updatenight/payments/sponsored-entries"
		);
		const previous = sponsorship.entryId ? String(sponsorship.entryId) : null;
		if (previous && previous !== fields.entryId) {
			await syncSponsoredEntry(previous);
		}
		await syncSponsoredEntry(fields.entryId);
	}

	// The page promises a review within 24 hours, so the team is told now.
	await notifySponsorOnboarded(afterUpdate(sponsorship, update));

	return c.json({ ok: true });
});

sponsorships.get("/active", async (c) => {
	const { Sponsorship } = await import("@updatenight/db");
	const now = new Date();

	const active = await Sponsorship.find(
		{ status: "active", endsAt: { $gt: now } },
		{
			slot: 1,
			kind: 1,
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

	// Sponsor placements only: the paid positions of deals are not ads.
	return c.json(
		(active as { slot?: unknown }[]).filter((row) => !isDealSlot(row.slot))
	);
});

export { sponsorships };
