import { isPlanTier, type PlanTier } from "./constants.ts";

export interface SubscriptionAccess {
	currentPeriodEnd?: Date | string | null;
	expiresAt?: Date | string | null;
	status?: string;
	tier?: string;
}

/**
 * True while a stored subscription gives access: its status is active and
 * neither its expiry nor the end of its paid period has passed. A deadline
 * that cannot be read counts as passed.
 */
export function isSubscriptionCurrentlyActive(
	subscription: SubscriptionAccess | null | undefined,
	now = Date.now()
): boolean {
	if (subscription?.status !== "active") {
		return false;
	}

	for (const end of [subscription.expiresAt, subscription.currentPeriodEnd]) {
		if (end == null) {
			continue;
		}

		const endTime = end instanceof Date ? end.getTime() : Date.parse(end);
		if (!Number.isFinite(endTime) || endTime <= now) {
			return false;
		}
	}

	return true;
}

/**
 * The plan a stored subscription gives right now. This is the one place that
 * turns a subscription into a plan: quotas, the library, billing and the
 * team rules all go through it. No subscription, an ended one, or one with a
 * plan name this code does not know is the free plan.
 */
export function tierOfSubscription(
	subscription: SubscriptionAccess | null | undefined,
	now = Date.now()
): PlanTier {
	if (!(subscription && isSubscriptionCurrentlyActive(subscription, now))) {
		return "free";
	}
	return isPlanTier(subscription.tier) ? subscription.tier : "free";
}
