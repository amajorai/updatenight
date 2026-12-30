/**
 * Takes a paid position of a deal away again: after a full refund, or when an
 * admin cancels it. Only what this row gave is taken. A position the deal
 * holds from another payment comes back.
 */
import {
	DEAL_SLOT_TIERS,
	type DealSlot,
	isDealSlot,
} from "@updatenight/config";
import {
	configuredProduct,
	type DealSlotOrder,
	type StoredDealSlot,
} from "./deal-slots.ts";

// The paid positions, highest first.
const HIGHEST_FIRST: DealSlot[] = ["deal-hero", "deal-pass", "deal-featured"];

interface PlacedDeal {
	_id: unknown;
	featured?: string;
}

/** What the deal still has without the row that ended. */
async function restorePosition(
	deal: PlacedDeal,
	passRuns: boolean
): Promise<void> {
	const { Deal, Sponsorship } = await import("@updatenight/db");
	const paid = await Sponsorship.find({
		dealId: deal._id,
		status: "active",
		dealNote: { $exists: false },
	})
		.select("slot")
		.lean<{ _id: unknown; slot: string }[]>();
	const slot = HIGHEST_FIRST.find((candidate) =>
		candidate === "deal-pass"
			? passRuns
			: paid.some((row) => row.slot === candidate)
	);
	const source = paid.find((row) => row.slot === slot);
	await Deal.updateOne(
		// An admin may have moved the deal in the meantime.
		{ _id: deal._id, featured: deal.featured },
		{
			$set: {
				featured: slot ? DEAL_SLOT_TIERS[slot].featured : "none",
				...(source ? { sponsorshipId: source._id } : {}),
			},
			...(source ? {} : { $unset: { sponsorshipId: "" } }),
		}
	);
}

/** True when a Deal Pass still runs for the merchant of this row. */
async function passRunsFor(row: StoredDealSlot, now: Date): Promise<boolean> {
	const { MerchantContact, Sponsorship } = await import("@updatenight/db");
	const contact = row.merchantContactId
		? await MerchantContact.findById(row.merchantContactId)
				.select("dealPassUntil")
				.lean<{ dealPassUntil?: Date | null } | null>()
		: null;
	if (contact?.dealPassUntil && contact.dealPassUntil > now) {
		return true;
	}
	if (!row.merchantUrl) {
		return false;
	}
	// A pass that somebody else of the same merchant paid for.
	const other = await Sponsorship.findOne({
		slot: "deal-pass",
		merchantUrl: row.merchantUrl,
		status: "active",
		endsAt: { $gt: now },
	})
		.select("_id")
		.lean<{ _id: unknown } | null>();
	return other !== null;
}

/** Ends the year of a pass, unless something else set a later end. */
async function endPassYear(row: StoredDealSlot): Promise<void> {
	if (!(row.merchantContactId && row.endsAt)) {
		return;
	}
	const { MerchantContact, Sponsorship } = await import("@updatenight/db");
	const others = await Sponsorship.find({
		slot: "deal-pass",
		merchantContactId: row.merchantContactId,
		status: "active",
	})
		.select("endsAt")
		.lean<{ endsAt?: Date }[]>();
	const ends = others.flatMap((other) => (other.endsAt ? [other.endsAt] : []));
	const latest = ends.toSorted((a, b) => b.getTime() - a.getTime())[0];
	await MerchantContact.updateOne(
		{ _id: row.merchantContactId, dealPassUntil: row.endsAt },
		latest
			? { $set: { dealPassUntil: latest } }
			: { $unset: { dealPassUntil: "" } }
	);
}

/**
 * Takes away what a deal slot row gave. The row itself must be ended first,
 * so it no longer counts. Doing it again changes nothing.
 */
export async function endDealSlot(
	row: StoredDealSlot,
	now: Date = new Date()
): Promise<void> {
	if (!isDealSlot(row.slot)) {
		return;
	}
	const { Deal } = await import("@updatenight/db");
	if (row.slot === "deal-pass") {
		await endPassYear(row);
		if (!row.merchantUrl || (await passRunsFor(row, now))) {
			return;
		}
		const listed = await Deal.find({
			merchantUrl: row.merchantUrl,
			featured: "pass",
		})
			.select("featured")
			.lean<PlacedDeal[]>();
		for (const deal of listed) {
			await restorePosition(deal, false);
		}
		return;
	}
	const deal = await Deal.findOne({
		_id: row.dealId,
		sponsorshipId: row._id,
		featured: DEAL_SLOT_TIERS[row.slot].featured,
	})
		.select("featured")
		.lean<PlacedDeal | null>();
	if (deal) {
		await restorePosition(deal, await passRunsFor(row, now));
	}
}

/**
 * Applies `order.refunded` of a deal slot. A part refund keeps the position.
 * The order is written on the row, so its payment gives nothing when that
 * event arrives late.
 */
export async function applyDealSlotRefunded(
	order: DealSlotOrder,
	now: Date = new Date()
): Promise<void> {
	if (!(order.status === "refunded" && order.id && order.onboardToken)) {
		return;
	}
	const { Sponsorship } = await import("@updatenight/db");
	const row = await Sponsorship.findOne({
		onboardToken: order.onboardToken,
	}).lean<StoredDealSlot | null>();
	if (!(row && isDealSlot(row.slot))) {
		return;
	}
	const paidThisRow = row.polarOrderId
		? row.polarOrderId === order.id
		: order.productId ===
			configuredProduct(DEAL_SLOT_TIERS[row.slot].productEnv);
	if (!paidThisRow) {
		return;
	}
	await Sponsorship.updateOne(
		{ _id: row._id },
		{ $set: { status: "canceled", polarOrderId: order.id } }
	);
	await endDealSlot(row, now);
}
