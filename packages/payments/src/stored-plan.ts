/**
 * The plan row of an account, and the events that end the plan on it. A plan
 * is ended only on the row that came from the same Polar subscription or
 * order: the writes name it in their filter, so a purchase that is stored in
 * between is not touched.
 */
import {
	type SubscriptionAccess,
	tierOfSubscription,
} from "@updatenight/config";

export type StoredPlan = SubscriptionAccess & {
	polarId?: string;
	/** One-time orders of this account that were refunded in full. */
	refundedOrderIds?: string[];
};

/** The subscription row of a user as it is stored now. */
export async function storedPlanOf(userId: string): Promise<StoredPlan | null> {
	const { Subscription } = await import("@updatenight/db");
	return Subscription.findOne({ userId }).lean<StoredPlan | null>();
}

/**
 * True when the user holds a running plan that did not come from the Polar
 * object `polarId`. An event of another, older purchase of the same user
 * must not cancel or downgrade what a later purchase gave: a Lifetime plan, a
 * Project Pack or a newer subscription.
 */
export function runsFromAnotherPurchase(
	stored: StoredPlan | null,
	polarId: string | undefined
): boolean {
	return tierOfSubscription(stored) !== "free" && stored?.polarId !== polarId;
}

/** True when the order was refunded, so its payment gives nothing any more. */
export function wasRefunded(
	stored: StoredPlan | null,
	orderId: string
): boolean {
	return stored?.refundedOrderIds?.includes(orderId) ?? false;
}

/**
 * The row a paid order may write: the user's, unless a refund of that order
 * is marked on it. A refund stored after the row was read makes the upsert
 * fail on the unique user, and the order is ignored when it is sent again.
 */
export function rowForPaidOrder(userId: string, orderId: string) {
	return { userId, refundedOrderIds: { $ne: orderId } };
}

interface SubscriptionEnding {
	currentPeriodEnd?: string;
	/** The Polar subscription id. */
	id?: string;
	status?: string;
	userId: string;
}

/**
 * Applies `subscription.canceled` and `subscription.revoked`. Polar sends the
 * first one also when a customer cancels for the end of the paid period. The
 * subscription is then still active, so the plan stays and ends by its date.
 */
export async function endSubscriptionPlan(
	type: "subscription.canceled" | "subscription.revoked",
	{ currentPeriodEnd, id, status, userId }: SubscriptionEnding
): Promise<void> {
	if (!id || runsFromAnotherPurchase(await storedPlanOf(userId), id)) {
		return;
	}
	const { Subscription } = await import("@updatenight/db");
	const paidUntil = Date.parse(currentPeriodEnd ?? "");
	if (
		type === "subscription.canceled" &&
		status === "active" &&
		Number.isFinite(paidUntil)
	) {
		// Never an earlier date: an old event that is delivered again must not
		// take away a period that was paid since.
		const end = new Date(paidUntil);
		await Subscription.findOneAndUpdate(
			{
				userId,
				polarId: id,
				status: "active",
				$or: [{ currentPeriodEnd: null }, { currentPeriodEnd: { $lt: end } }],
			},
			{ currentPeriodEnd: end }
		);
		return;
	}
	await Subscription.findOneAndUpdate(
		{ userId, polarId: id },
		{ status: "canceled" }
	);
}

interface RefundedOrder {
	/** The Polar order id. */
	id?: string;
	/** The plan the order gives as a one-time purchase, or null. */
	plan: "lifetime" | "pro" | null;
	status?: string;
	userId?: string;
}

/**
 * Ends the plan that came from a fully refunded order. A part refund and the
 * refund of any other order leave the plan as it is. The order is marked
 * first, so its payment event gives nothing when it arrives late or again,
 * also after the user bought another plan.
 */
export async function endRefundedPlan({
	id,
	plan,
	status,
	userId,
}: RefundedOrder): Promise<void> {
	if (!(status === "refunded" && id && userId)) {
		return;
	}
	const { Subscription } = await import("@updatenight/db");
	if (plan) {
		await Subscription.findOneAndUpdate(
			{ userId },
			{
				$addToSet: { refundedOrderIds: id },
				// The refund came before the payment: the row it would have left.
				$setOnInsert: { tier: plan, status: "canceled", polarId: id },
			},
			{ upsert: true }
		);
	}
	await Subscription.findOneAndUpdate(
		{ userId, polarId: id },
		{ status: "canceled" }
	);
}
