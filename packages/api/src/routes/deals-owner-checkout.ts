/**
 * The checkout of a featured position for a merchant's deal (off by
 * default).
 */
import { randomUUID } from "node:crypto";
import {
	DEAL_SLOT_TIERS,
	DEAL_SLOTS,
	type DealSlot,
	dealsCheckoutEnabled,
	fullHeroCountry,
} from "@updatenight/config";
import { z } from "zod";
import {
	admitSponsorCheckout,
	entryIdSchema,
	PublicWriteLimitError,
	publicWriteIdentity,
} from "../lib/public-writes.ts";
import {
	type Ctx,
	type FormAccess,
	formAccess,
	isRefusal,
	NO_STORE,
	refuse,
} from "./deals-owner-access.ts";

/** A started hero checkout holds its slot this long while the buyer pays. */
const HERO_HOLD_MS = 30 * 60 * 1000;
const MAX_TOKEN_FIELD = 200;

const dealSlotCheckoutInput = z.object({
	slot: z.enum(DEAL_SLOTS),
	token: z.string().min(1).max(MAX_TOKEN_FIELD),
	dealId: entryIdSchema.optional(),
});

interface StoredDeal {
	_id: unknown;
	countries?: string[];
	featured?: string;
	rejectedAt?: Date | null;
	status?: string;
}

/** The merchant's own deal in the campaign of the link, or null. */
async function ownDeal(
	access: FormAccess,
	dealId: string
): Promise<StoredDeal | null> {
	const { Deal } = await import("@updatenight/db");
	// The id from the request only selects among the deals of this
	// merchant in this campaign; any other deal is "not found".
	return (await Deal.findOne({
		_id: dealId.toLowerCase(),
		campaignId: access.campaign._id,
		merchantUrl: access.contact.merchantUrl,
	})
		.select("countries featured status rejectedAt")
		.lean()) as StoredDeal | null;
}

/** The country without a free hero slot for this deal, or null. */
async function heroFullIn(
	access: FormAccess,
	deal: StoredDeal,
	now: Date
): Promise<string | null> {
	const { Sponsorship } = await import("@updatenight/db");
	// Paid heroes, and checkouts started in the last half hour.
	const taken = (await Sponsorship.find({
		slot: "deal-hero",
		campaignId: access.campaign._id,
		dealNote: { $exists: false },
		$or: [
			{ status: "active" },
			{
				status: "pending",
				createdAt: { $gt: new Date(now.getTime() - HERO_HOLD_MS) },
			},
		],
	})
		.select("countries")
		.lean()) as { countries?: string[] }[];
	return fullHeroCountry(
		taken.map((row) => row.countries ?? []),
		deal.countries ?? [],
		DEAL_SLOT_TIERS["deal-hero"].maxPerCountry
	);
}

type SlotCheck =
	| { deal: StoredDeal | null }
	| { error: string; reason: string; status: 400 | 404 | 409 };

async function checkSlot(
	access: FormAccess,
	slot: DealSlot,
	dealId: string | undefined,
	now: Date
): Promise<SlotCheck> {
	if (slot === "deal-pass") {
		const until = access.contact.dealPassUntil;
		if (until instanceof Date && until.getTime() > now.getTime()) {
			return {
				status: 409,
				reason: "owned",
				error: "You already have a Deal Pass.",
			};
		}
		return { deal: null };
	}
	if (!dealId) {
		return {
			status: 400,
			reason: "deal",
			error: "Choose the deal this position is for.",
		};
	}
	const deal = await ownDeal(access, dealId);
	if (!deal) {
		return { status: 404, reason: "deal", error: "Deal not found." };
	}
	if (deal.status === "expired" || deal.rejectedAt) {
		return {
			status: 409,
			reason: "deal",
			error: "This deal is no longer listed.",
		};
	}
	const taken =
		slot === "deal-hero" ? deal.featured === "hero" : deal.featured !== "none";
	if (taken) {
		return {
			status: 409,
			reason: "owned",
			error: "This deal already has this position or a higher one.",
		};
	}
	if (slot === "deal-hero") {
		const full = await heroFullIn(access, deal, now);
		if (full) {
			return {
				status: 409,
				reason: "full",
				error: `All hero spots for ${full} are taken.`,
			};
		}
	}
	return { deal };
}

/**
 * Starts the checkout of a deal slot. Called by the sponsorship checkout
 * route for the deal slots. Off unless DEALS_CHECKOUT_ENABLED is "true".
 * The buyer is the merchant of a signed form link; the price is the one of
 * the Polar product the server picks for the slot; the deal must be the
 * merchant's own. Nothing about the price is read from the request.
 */
export async function dealSlotCheckout(c: Ctx, raw: unknown) {
	c.header("Cache-Control", NO_STORE);
	if (!dealsCheckoutEnabled(process.env)) {
		return c.json(
			{ error: "Featured spots are not for sale yet.", reason: "disabled" },
			503
		);
	}
	const input = dealSlotCheckoutInput.safeParse(raw);
	if (!input.success) {
		return c.json({ error: "Invalid request" }, 400);
	}
	const now = new Date();
	const access = await formAccess(input.data.token, now);
	if (isRefusal(access)) {
		return refuse(c, access);
	}
	const { slot } = input.data;
	const check = await checkSlot(access, slot, input.data.dealId, now);
	if ("error" in check) {
		return c.json({ error: check.error, reason: check.reason }, check.status);
	}
	try {
		await admitSponsorCheckout(publicWriteIdentity(c.req.raw.headers, null));
	} catch (error) {
		if (error instanceof PublicWriteLimitError) {
			return c.json({ error: error.message }, 429);
		}
		throw error;
	}

	const { Sponsorship } = await import("@updatenight/db");
	// A random key that ties the payment event to this row. It is never
	// given to the buyer and opens nothing.
	const onboardToken = randomUUID();
	await Sponsorship.create({
		slot,
		status: "pending",
		onboardToken,
		campaignId: access.campaign._id,
		merchantContactId: access.claims.contactId,
		merchantUrl: access.contact.merchantUrl,
		...(check.deal
			? { dealId: check.deal._id, countries: check.deal.countries ?? [] }
			: {}),
	});

	const successUrl = `${process.env.CORS_ORIGIN ?? ""}/deals/submit?paid=1`;
	const {
		CheckoutNotAvailableError,
		CheckoutNotConfiguredError,
		createDealSlotCheckout,
	} = await import("@updatenight/payments");
	try {
		return c.json(await createDealSlotCheckout(slot, onboardToken, successUrl));
	} catch (error) {
		// No checkout was started, so the row that waited for it goes again.
		await Sponsorship.deleteOne({ onboardToken, status: "pending" });
		if (error instanceof CheckoutNotConfiguredError) {
			return c.json(
				{
					error: "Checkout is not configured for this position.",
					reason: "not_configured",
				},
				503
			);
		}
		if (error instanceof CheckoutNotAvailableError) {
			return c.json({ error: "This position is not for sale." }, 400);
		}
		return c.json({ error: "Checkout failed" }, 502);
	}
}
