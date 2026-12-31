import type { PURCHASABLE_TIERS } from "@updatenight/config";
import {
	type SubscriptionAccess,
	tierOfSubscription,
} from "./subscription-access.ts";

export const PLAN_ALREADY_ACTIVE = {
	error:
		"Your account already has a paid plan. You can manage it on your account page.",
	reason: "already_active",
} as const;

/**
 * Whether the account already has what this checkout would sell. The pages hide
 * the button, but a page that was loaded earlier does not know the new plan.
 * Every paid plan includes Pro, and a plan with a declined payment still runs
 * at the payment service. Lifetime can be bought on top of any other plan.
 */
export async function holdsPlanAlready(
	userId: string,
	tier: (typeof PURCHASABLE_TIERS)[number]
): Promise<boolean> {
	const { Subscription } = await import("@updatenight/db");
	const sub = await Subscription.findOne({
		userId,
	}).lean<SubscriptionAccess | null>();
	const held = tierOfSubscription(sub);
	if (tier === "lifetime") {
		return held === "lifetime";
	}
	return held !== "free" || sub?.status === "past_due";
}
