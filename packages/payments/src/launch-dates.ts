/**
 * A paid launch day: its checkout, and what the paid order gives. Off until
 * POLAR_LAUNCH_DATE_PRODUCT_ID names a one-time product. The payment event
 * only names a key; the project, the day and the owner come from the row
 * this site stored for that key when the checkout started.
 */
import type { LaunchRecord } from "@updatenight/db";
import { env } from "@updatenight/env/server";
import { launchDayOf } from "@updatenight/types/launches";
import { CheckoutNotConfiguredError } from "./checkout-errors.ts";
import {
	claimPlace,
	closePastLaunches,
	releaseExpiredHolds,
} from "./launch-places.ts";
import { getClient, setting } from "./polar-client.ts";

export {
	CheckoutNotAvailableError,
	CheckoutNotConfiguredError,
} from "./checkout-errors.ts";

/** The `type` in the checkout metadata of a launch day order. */
export const LAUNCH_DATE_EVENT_TYPE = "launch-date";

const PRODUCT_KEY = "POLAR_LAUNCH_DATE_PRODUCT_ID";

/** Whether a launch day can be bought. Without it no page offers one. */
export function launchDatesForSale(): boolean {
	return (
		setting(PRODUCT_KEY) !== null && Boolean(env.POLAR_ACCESS_TOKEN?.trim())
	);
}

/** Starts the checkout of one held place. The price is the product's own. */
export async function createLaunchDateCheckout(
	key: string,
	successUrl: string
): Promise<{ url: string }> {
	const productId = setting(PRODUCT_KEY);
	if (!productId) {
		throw new CheckoutNotConfiguredError("Launch days are not for sale.");
	}
	const checkout = await getClient().checkouts.create({
		products: [productId],
		successUrl,
		allowDiscountCodes: false,
		metadata: { type: LAUNCH_DATE_EVENT_TYPE, onboardToken: key },
	});
	return { url: checkout.url };
}

/** What a verified order event says, already picked from the event. */
export interface LaunchDateOrder {
	/** The Polar order id. */
	id?: string;
	/** The key the checkout was started with (checkout metadata). */
	onboardToken?: string;
	/** The product the order is for. */
	productId?: string;
	/** The order's own status: "paid" gives the day, "refunded" takes it back. */
	status?: string;
}

export type LaunchDateOutcome =
	| "already_applied"
	| "ignored"
	| "scheduled"
	/** Paid, but the day is gone or full: the owner picks another day. */
	| "unplaced";

/** How often a row that changed during the payment is read again. */
const ATTEMPTS = 4;

/** The fields a paid order writes, in the same write that gives the day. */
function paidFields(orderId: string, now: Date) {
	return { polarOrderId: orderId, paidAt: now };
}

/** The held place is still there: it becomes the launch. */
async function keepPlace(
	row: LaunchRecord,
	orderId: string,
	now: Date
): Promise<boolean> {
	const { Launch } = await import("@updatenight/db");
	const result = await Launch.updateOne(
		{
			_id: row._id,
			status: "held",
			day: row.day,
			polarOrderId: { $exists: false },
		},
		{
			$set: { ...paidFields(orderId, now), status: "scheduled" },
			$unset: { holdExpiresAt: 1, checkoutUrl: 1 },
		}
	);
	return result.matchedCount > 0;
}

/** The hold ran out before the payment came: take a place of that day again. */
async function takePlaceAgain(row: LaunchRecord, orderId: string, now: Date) {
	const { Launch } = await import("@updatenight/db");
	await closePastLaunches(row.projectId, launchDayOf(now));
	return await claimPlace(
		row.day,
		"paid",
		async (place) =>
			await Launch.findOneAndUpdate(
				{
					_id: row._id,
					status: row.status,
					polarOrderId: { $exists: false },
				},
				{
					$set: {
						...paidFields(orderId, now),
						status: "scheduled",
						place,
						openFor: row.projectId,
					},
				},
				{ new: true }
			).lean<LaunchRecord | null>()
	);
}

/** The payment is kept on the launch, which waits for another day. */
async function keepWithoutPlace(
	row: LaunchRecord,
	orderId: string,
	now: Date
): Promise<boolean> {
	const { Launch } = await import("@updatenight/db");
	const result = await Launch.updateOne(
		{
			_id: row._id,
			status: row.status,
			polarOrderId: { $exists: false },
		},
		{
			$set: { ...paidFields(orderId, now), status: "unplaced" },
			$unset: { place: 1, openFor: 1, holdExpiresAt: 1, checkoutUrl: 1 },
		}
	);
	return result.matchedCount > 0;
}

/** Money came in and nothing was given: somebody has to look at the order. */
function reportUnused(orderId: string, reason: string): LaunchDateOutcome {
	console.error(`[payments] paid launch day order ${orderId}: ${reason}`);
	return "ignored";
}

/** One try to give the day; null when the row changed under it. */
async function give(
	row: LaunchRecord,
	orderId: string,
	now: Date
): Promise<LaunchDateOutcome | null> {
	if (row.day >= launchDayOf(now)) {
		if (row.status === "held") {
			return (await keepPlace(row, orderId, now)) ? "scheduled" : null;
		}
		const taken = await takePlaceAgain(row, orderId, now);
		if (taken.launch) {
			return "scheduled";
		}
		if (taken.refused === "gone") {
			return null;
		}
	}
	return (await keepWithoutPlace(row, orderId, now)) ? "unplaced" : null;
}

/**
 * Gives the launch day of a paid order. Everything must hold: the order says
 * it is paid, its key names a launch of this site and the paid product is
 * the one configured. The same order delivered again gives nothing more,
 * and a second order can never touch a launch that is already paid for.
 */
export async function applyLaunchDatePaid(
	order: LaunchDateOrder,
	now: Date = new Date()
): Promise<LaunchDateOutcome> {
	if (!(order.status === "paid" && order.id && order.onboardToken)) {
		return "ignored";
	}
	const product = setting(PRODUCT_KEY);
	if (!(product && order.productId === product)) {
		return reportUnused(order.id, "not the configured product");
	}
	await releaseExpiredHolds(now);
	const { Launch } = await import("@updatenight/db");
	for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
		const row = await Launch.findOne({
			checkoutKey: order.onboardToken,
		}).lean<LaunchRecord | null>();
		if (!row) {
			return reportUnused(order.id, "no launch has its key");
		}
		if (row.polarOrderId) {
			return row.polarOrderId === order.id
				? "already_applied"
				: reportUnused(order.id, "its launch was paid by another order");
		}
		const outcome = await give(row, order.id, now);
		if (outcome) {
			return outcome;
		}
	}
	// The webhook answers an error, and the payment provider sends it again.
	throw new Error("The launch kept changing while its payment was applied.");
}

/**
 * Takes the launch of a fully refunded order off its day, so the place can be
 * sold again. A part refund keeps the launch, and so does a day that is over.
 * The order is written on the launch, so its payment event gives nothing
 * when it arrives after the refund. Another order's launch is not touched.
 */
export async function applyLaunchDateRefunded(
	order: LaunchDateOrder,
	now: Date = new Date()
): Promise<"canceled" | "ignored"> {
	if (!(order.status === "refunded" && order.id && order.onboardToken)) {
		return "ignored";
	}
	const { Launch } = await import("@updatenight/db");
	const result = await Launch.updateOne(
		{
			checkoutKey: order.onboardToken,
			// This order, or none yet: null also matches a missing field.
			polarOrderId: { $in: [order.id, null] },
			$or: [
				{ status: { $ne: "scheduled" } },
				{ status: "scheduled", day: { $gte: launchDayOf(now) } },
			],
		},
		{
			$set: { polarOrderId: order.id, refundedAt: now, status: "canceled" },
			$unset: { place: 1, openFor: 1, holdExpiresAt: 1, checkoutUrl: 1 },
		}
	);
	return result.matchedCount > 0 ? "canceled" : "ignored";
}
