import { connectedDb } from "../connected-db.ts";
import { AccountKeptError } from "./kept-error.ts";

export interface StoredPlan {
	expiresAt?: Date | null;
	polarId?: string | null;
	status?: string | null;
	tier?: string | null;
}

/**
 * What a plan asks for before its account may go. Only a plan that charges
 * again matters: one bought once (Lifetime, a project pack, free months) has
 * an end or no price, and the row stays as a payment record.
 */
export function planAtRemoval(
	plan: StoredPlan | null
): "end" | "nothing" | "overdue" {
	const renews =
		plan?.polarId &&
		!plan.expiresAt &&
		plan.tier !== "lifetime" &&
		plan.tier !== "free";
	if (!renews) {
		return "nothing";
	}
	if (plan.status === "active") {
		return "end";
	}
	return plan.status === "past_due" ? "overdue" : "nothing";
}

const NOT_ENDED =
	"The paid plan could not be ended, so the account is not deleted. Try again, or end the plan in Polar first.";

/**
 * Ends the plan of an account that is being deleted, so it never renews. The
 * payment records stay. Throws while a plan can still charge the person.
 */
export async function endPlan(userId: string): Promise<void> {
	const { Subscription } = await connectedDb();
	const plan = await Subscription.findOne({ userId }).lean<StoredPlan | null>();
	const todo = planAtRemoval(plan);
	if (todo === "nothing") {
		return;
	}
	if (todo === "overdue") {
		throw new AccountKeptError(
			"A payment for the plan is overdue and may still be tried again. End the plan in Polar first, then delete the account."
		);
	}
	const { cancelSubscription } = await import("@updatenight/payments");
	try {
		await cancelSubscription(userId);
	} catch (error) {
		const name = error instanceof Error ? error.name : "error";
		// Polar ended it already, for example on an earlier try.
		if (name === "AlreadyCanceledSubscription") {
			return;
		}
		console.error(`[account-removal] plan not ended: ${name}`);
		throw new AccountKeptError(NOT_ENDED);
	}
}
