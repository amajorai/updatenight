/**
 * The paid positions of a deal (featured, hero, Deal Pass) once their order
 * is paid. The payment event only names a key; the slot, the deal, the
 * campaign and the merchant come from the row this site stored for that key
 * when the checkout started. A deal id or a price in an event is never read.
 */
import {
	DEAL_PASS_DAYS,
	DEAL_SLOT_TIERS,
	dealPositionsBelow,
	fullHeroCountry,
	isDealSlot,
} from "@updatenight/config";

/** The `type` in the checkout metadata of a deal slot order. */
export const DEAL_SLOT_EVENT_TYPE = "deal-slot";

const DAY_MS = 86_400_000;

/** What a verified `order.paid` event says, already picked from the event. */
export interface DealSlotOrder {
	buyerEmail?: string;
	/** The Polar order id. */
	id?: string;
	/** The key the checkout was started with (checkout metadata). */
	onboardToken?: string;
	/** The product the order is for. */
	productId?: string;
	/** The order's own status; only "paid" gives anything. */
	status?: string;
}

export type DealSlotOutcome =
	| "ignored"
	| "already_applied"
	| "featured"
	| "pass"
	| "needs_review";

export interface StoredDealSlot {
	_id: unknown;
	campaignId?: unknown;
	dealId?: unknown;
	endsAt?: Date | null;
	merchantContactId?: unknown;
	merchantUrl?: string;
	polarOrderId?: string;
	slot: string;
	status?: string;
}

export function configuredProduct(key: string): string | null {
	const value = process.env[key]?.trim();
	return value ? value : null;
}

/**
 * Gives the position of a paid deal slot order. Everything must hold: the
 * order says it is paid, its key names a waiting deal slot row of this
 * site, and the paid product is exactly the one configured for that row's
 * slot. The same order delivered again changes nothing, and an order can
 * never move a row that another order already paid for.
 */
export async function applyDealSlotPaid(
	order: DealSlotOrder,
	now: Date = new Date()
): Promise<DealSlotOutcome> {
	if (!(order.status === "paid" && order.id && order.onboardToken)) {
		return "ignored";
	}
	const { Sponsorship } = await import("@updatenight/db");
	const row = await Sponsorship.findOne({
		onboardToken: order.onboardToken,
	}).lean<StoredDealSlot | null>();
	if (!(row && isDealSlot(row.slot))) {
		return "ignored";
	}
	if (row.polarOrderId && row.polarOrderId !== order.id) {
		return "ignored";
	}
	if (row.status === "active" && row.polarOrderId === order.id) {
		return "already_applied";
	}
	if (row.status !== "pending") {
		return "ignored";
	}
	const tier = DEAL_SLOT_TIERS[row.slot];
	const expected = configuredProduct(tier.productEnv);
	if (!(expected && order.productId === expected)) {
		return "ignored";
	}
	// Tie the row to this order first. A second delivery of the same order
	// passes and repeats the steps below, which all write the same values.
	const claimed = await Sponsorship.updateOne(
		{
			_id: row._id,
			status: "pending",
			$or: [{ polarOrderId: { $exists: false } }, { polarOrderId: order.id }],
		},
		{
			$set: {
				polarOrderId: order.id,
				startsAt: now,
				...(order.buyerEmail ? { buyerEmail: order.buyerEmail } : {}),
			},
		}
	);
	if (!claimed.matchedCount) {
		return "ignored";
	}
	const outcome =
		row.slot === "deal-pass"
			? await givePass(row, now)
			: await givePosition(row, row.slot, now);
	await recordPurchaseConsent(row, now);
	return outcome;
}

async function finish(
	row: StoredDealSlot,
	fields: Record<string, unknown>
): Promise<void> {
	const { Sponsorship } = await import("@updatenight/db");
	await Sponsorship.updateOne(
		{ _id: row._id },
		{ $set: { status: "active", ...fields } }
	);
}

/** A Deal Pass: a year on the merchant, and its listed deals move up. */
async function givePass(
	row: StoredDealSlot,
	now: Date
): Promise<DealSlotOutcome> {
	const endsAt = new Date(now.getTime() + DEAL_PASS_DAYS * DAY_MS);
	const { Deal, MerchantContact } = await import("@updatenight/db");
	if (row.merchantContactId) {
		await MerchantContact.updateOne(
			{ _id: row.merchantContactId },
			{ $max: { dealPassUntil: endsAt } }
		);
	}
	if (row.merchantUrl) {
		await Deal.updateMany(
			{
				merchantUrl: row.merchantUrl,
				status: { $in: ["draft", "published"] },
				endsAt: { $gt: now },
				featured: { $in: dealPositionsBelow("deal-pass") },
			},
			{ $set: { featured: "pass", sponsorshipId: row._id } }
		);
	}
	await finish(row, { endsAt });
	return "pass";
}

/** A featured or hero position of one deal, until its campaign ends. */
async function givePosition(
	row: StoredDealSlot,
	slot: "deal-featured" | "deal-hero",
	now: Date
): Promise<DealSlotOutcome> {
	const { Campaign, Deal, Sponsorship } = await import("@updatenight/db");
	const [deal, campaign] = await Promise.all([
		row.dealId && row.campaignId
			? Deal.findOne({ _id: row.dealId, campaignId: row.campaignId })
					.select("countries sponsorshipId")
					.lean<{
						_id: unknown;
						countries?: string[];
						sponsorshipId?: unknown;
					} | null>()
			: null,
		row.campaignId
			? Campaign.findById(row.campaignId)
					.select("endsAt")
					.lean<{ endsAt?: Date } | null>()
			: null,
	]);
	if (!(deal && campaign?.endsAt)) {
		await finish(row, {
			endsAt: campaign?.endsAt ?? now,
			dealNote:
				"Paid, but the deal or its campaign is gone. Refund or assign by hand.",
		});
		return "needs_review";
	}
	const countries = deal.countries ?? [];
	if (slot === "deal-hero") {
		// Counted again at payment: two buyers may have started a checkout
		// for the last slot. Rows with a note hold no slot.
		const others = await Sponsorship.find({
			slot: "deal-hero",
			campaignId: row.campaignId,
			status: "active",
			dealNote: { $exists: false },
			_id: { $ne: row._id },
		})
			.select("countries")
			.lean<{ countries?: string[] }[]>();
		const full = fullHeroCountry(
			others.map((other) => other.countries ?? []),
			countries,
			DEAL_SLOT_TIERS["deal-hero"].maxPerCountry
		);
		if (full) {
			await finish(row, {
				endsAt: campaign.endsAt,
				dealNote: `Paid, but the hero spots for ${full} were full. Refund or move by hand.`,
			});
			return "needs_review";
		}
	}
	// Only moves a deal up: a featured order never replaces a hero position.
	const moved = await Deal.updateOne(
		{ _id: deal._id, featured: { $in: dealPositionsBelow(slot) } },
		{
			$set: {
				featured: DEAL_SLOT_TIERS[slot].featured,
				sponsorshipId: row._id,
			},
		}
	);
	// Nothing moved: another payment gave the deal this position or a higher
	// one, so the buyer paid twice. The same order sent again finds its own.
	const isOwn = String(deal.sponsorshipId ?? "") === String(row._id);
	if (!(moved.matchedCount || isOwn)) {
		await finish(row, {
			endsAt: campaign.endsAt,
			dealNote:
				"Paid, but the deal already had this position or a higher one. Refund by hand.",
		});
		return "needs_review";
	}
	await finish(row, { endsAt: campaign.endsAt, countries });
	return "featured";
}

/**
 * Buying a slot is an opt-in to campaign mail (deals plan, email rules).
 * Only a contact without a consent gets one, and optedOut is not touched:
 * an unsubscribe stays for good.
 */
async function recordPurchaseConsent(
	row: StoredDealSlot,
	now: Date
): Promise<void> {
	if (!row.merchantContactId) {
		return;
	}
	const { MerchantContact } = await import("@updatenight/db");
	await MerchantContact.updateOne(
		{ _id: row.merchantContactId, consentAt: { $exists: false } },
		{ $set: { consentAt: now, consentSource: "slot_purchased" } }
	);
}
