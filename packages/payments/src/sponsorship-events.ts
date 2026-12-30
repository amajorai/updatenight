import { SPONSORSHIP_TIERS } from "@updatenight/config";
import { setting } from "./polar-client.ts";
import { isPaidOrder, metadataText, type WebhookData } from "./polar-events.ts";
import { SPONSORSHIP_PRODUCT_KEYS } from "./polar-products.ts";
import {
	isSponsorshipSlot,
	type StoredSponsorship,
	syncSponsoredEntry,
} from "./sponsored-entries.ts";

export function isSponsorshipEvent(data: WebhookData): boolean {
	return (
		data.product?.metadata?.type === "sponsorship" ||
		data.metadata?.type === "sponsorship" ||
		Boolean(data.metadata?.onboardToken) ||
		Boolean(data.product?.metadata?.onboardToken)
	);
}

type SponsorshipPolarField = "polarOrderId" | "polarSubscriptionId";

// The sponsorship an event is about: the one its checkout was started for
// (the onboarding token in the checkout metadata), or the one already tied
// to that Polar subscription or order.
async function findSponsorship(
	data: WebhookData,
	onboardToken: string | undefined,
	field: SponsorshipPolarField
): Promise<StoredSponsorship | null> {
	if (!(onboardToken || data.id)) {
		return null;
	}
	const { Sponsorship } = await import("@updatenight/db");
	const row = await Sponsorship.findOne(
		onboardToken ? { onboardToken } : { [field]: data.id }
	).lean<StoredSponsorship | null>();
	// Only sponsor placements. The row of a paid deal position is moved by
	// its own handler alone, which checks the paid product; here it would
	// pass without one.
	return row && isSponsorshipSlot(row.slot) ? row : null;
}

// The first time an event ties a sponsorship to a Polar subscription or
// order, the paid product must be the one this site sells for that placement.
// Later events of the same Polar object pass, so a sponsor keeps the
// placement when the product id is replaced for a new price.
function paidForTheSlot(
	row: StoredSponsorship,
	data: WebhookData,
	field: SponsorshipPolarField
): boolean {
	if (row[field] && row[field] === data.id) {
		return true;
	}
	const expected = isSponsorshipSlot(row.slot)
		? setting(SPONSORSHIP_PRODUCT_KEYS[row.slot])
		: null;
	const productId = data.product?.id ?? data.product_id;
	return !(expected && productId && productId !== expected);
}

async function endSponsorship(row: StoredSponsorship): Promise<void> {
	const { Sponsorship } = await import("@updatenight/db");
	await Sponsorship.updateOne(
		{ _id: row._id },
		{ $set: { status: "canceled" } }
	);
	await syncSponsoredEntry(row.entryId);
}

// Subscription states in which nothing is paid for any more.
const ENDED_SUBSCRIPTION_STATES = new Set([
	"canceled",
	"incomplete_expired",
	"unpaid",
]);

async function handleSponsorshipSubscription(
	data: WebhookData,
	onboardToken: string | undefined,
	buyerEmail: string | undefined
): Promise<void> {
	const row = await findSponsorship(data, onboardToken, "polarSubscriptionId");
	if (!(row && data.id)) {
		return;
	}
	// Only a subscription that Polar reports as active is paid for. One that
	// has ended ends the placement; any other state changes nothing.
	if (data.status !== "active") {
		if (
			ENDED_SUBSCRIPTION_STATES.has(data.status ?? "") &&
			row.polarSubscriptionId === data.id
		) {
			await endSponsorship(row);
		}
		return;
	}
	if (!paidForTheSlot(row, data, "polarSubscriptionId")) {
		return;
	}
	// An admin ended this subscription. An event from before that can arrive
	// late and still says active.
	if (
		row.status === "canceled" &&
		row.stoppedByAdmin &&
		row.polarSubscriptionId === data.id
	) {
		return;
	}
	const update: Record<string, unknown> = {
		status: "active",
		polarSubscriptionId: data.id,
	};
	if (!row.startsAt) {
		update.startsAt = new Date();
	}
	if (buyerEmail) {
		update.buyerEmail = buyerEmail;
	}
	const paidUntil = Date.parse(data.current_period_end ?? "");
	if (Number.isFinite(paidUntil)) {
		update.endsAt = new Date(paidUntil);
	}
	const { Sponsorship } = await import("@updatenight/db");
	await Sponsorship.updateOne(
		{ _id: row._id },
		{ $set: update, $unset: { stoppedByAdmin: "" } }
	);
	await syncSponsoredEntry(row.entryId);
}

async function handleSponsorshipCanceled(
	data: WebhookData,
	onboardToken: string | undefined
): Promise<void> {
	const row = await findSponsorship(data, onboardToken, "polarSubscriptionId");
	if (!row) {
		return;
	}
	// The event of another subscription never ends this placement.
	if (row.polarSubscriptionId && row.polarSubscriptionId !== data.id) {
		return;
	}
	// Canceled for the end of the paid period: the sponsor paid until then,
	// so the placement runs until then and ends by its date.
	const paidUntil = Date.parse(data.current_period_end ?? "");
	if (
		data.status === "active" &&
		row.status === "active" &&
		Number.isFinite(paidUntil) &&
		paidUntil > Date.now()
	) {
		const { Sponsorship } = await import("@updatenight/db");
		await Sponsorship.updateOne(
			{ _id: row._id },
			{ $set: { endsAt: new Date(paidUntil) } }
		);
		await syncSponsoredEntry(row.entryId);
		return;
	}
	await endSponsorship(row);
}

// One-time placements (the featured listing) start with a paid order. An
// order that is only created, pending or refunded starts nothing, and the
// same order delivered again does not start the days over.
async function handleSponsorshipOrder(
	type: string,
	data: WebhookData,
	onboardToken: string | undefined,
	slot: string | undefined,
	buyerEmail: string | undefined
): Promise<void> {
	if (!(type === "order.paid" && isPaidOrder(data) && data.id)) {
		return;
	}
	const { Sponsorship } = await import("@updatenight/db");
	let row = await findSponsorship(data, onboardToken, "polarOrderId");
	if (!row) {
		// A paid order of a placement that was not started on this site (for
		// example from the Polar storefront) gets a row an admin can complete.
		if (onboardToken || !isSponsorshipSlot(slot)) {
			return;
		}
		row = { _id: null, slot };
	}
	if (!isSponsorshipSlot(row.slot)) {
		return;
	}
	const tier = SPONSORSHIP_TIERS[row.slot];
	// Monthly placements are driven by their subscription events alone; the
	// order of each billing cycle must not rewrite their dates.
	if (tier.recurring || row.polarOrderId === data.id) {
		return;
	}
	if (!paidForTheSlot(row, data, "polarOrderId")) {
		return;
	}
	const startsAt = new Date();
	const update: Record<string, unknown> = {
		status: "active",
		polarOrderId: data.id,
		startsAt,
		endsAt: new Date(startsAt.getTime() + tier.durationDays * 86_400_000),
	};
	if (buyerEmail) {
		update.buyerEmail = buyerEmail;
	}
	if (row._id === null) {
		await Sponsorship.updateOne(
			{ polarOrderId: data.id },
			{ $setOnInsert: { ...update, slot: row.slot } },
			{ upsert: true }
		);
		return;
	}
	await Sponsorship.updateOne({ _id: row._id }, { $set: update });
	await syncSponsoredEntry(row.entryId);
}

// A one-time placement ends when its order is refunded in full. The order is
// written on the row, so its payment starts nothing when it arrives late. A
// monthly placement follows its subscription, not the order of one month.
async function handleSponsorshipRefunded(
	data: WebhookData,
	onboardToken: string | undefined
): Promise<void> {
	if (!(data.status === "refunded" && data.id)) {
		return;
	}
	const row = await findSponsorship(data, onboardToken, "polarOrderId");
	if (!(row && isSponsorshipSlot(row.slot))) {
		return;
	}
	const isOtherOrder = row.polarOrderId && row.polarOrderId !== data.id;
	if (
		isOtherOrder ||
		SPONSORSHIP_TIERS[row.slot].recurring ||
		!paidForTheSlot(row, data, "polarOrderId")
	) {
		return;
	}
	const { Sponsorship } = await import("@updatenight/db");
	await Sponsorship.updateOne(
		{ _id: row._id },
		{ $set: { polarOrderId: data.id } }
	);
	await endSponsorship(row);
}

export async function handleSponsorshipWebhook(
	type: string,
	data: WebhookData
): Promise<void> {
	const onboardToken = metadataText(
		data.metadata?.onboardToken ?? data.product?.metadata?.onboardToken
	);
	const slot = metadataText(
		data.metadata?.slot ?? data.product?.metadata?.slot
	);
	const buyerEmail = data.customer?.email;

	if (type === "subscription.created" || type === "subscription.updated") {
		await handleSponsorshipSubscription(data, onboardToken, buyerEmail);
		return;
	}
	if (type === "subscription.canceled" || type === "subscription.revoked") {
		await handleSponsorshipCanceled(data, onboardToken);
		return;
	}
	if (type === "order.refunded") {
		await handleSponsorshipRefunded(data, onboardToken);
		return;
	}
	if (type === "order.created" || type === "order.paid") {
		await handleSponsorshipOrder(type, data, onboardToken, slot, buyerEmail);
	}
}
