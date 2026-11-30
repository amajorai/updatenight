import {
	QUOTAS,
	type SubscriptionAccess,
	tierOfSubscription,
} from "@updatenight/config";
import type { Tier } from "@updatenight/types";

const TIER_ORDER: Record<Tier, number> = {
	free: 0,
	pro: 1,
	studio: 2,
	team: 3,
	lifetime: 4,
};

/**
 * The plan of a user right now. Every server-side check of a plan goes
 * through here: an ended period, an expired pack, a canceled subscription or
 * an unknown plan name all give the free plan.
 */
export async function getTier(userId: string): Promise<Tier> {
	const { Subscription } = await import("@updatenight/db");
	const subscription = await Subscription.findOne({
		userId,
	}).lean<SubscriptionAccess | null>();
	return tierOfSubscription(subscription);
}

export function canSearch(_userId: string): boolean {
	return true;
}

/** Saves are not limited on any plan. */
export function canSave(_userId: string, _currentCount: number): boolean {
	return true;
}

/** Free accounts hold a limited number of folders, paid plans any number. */
export async function canCreateFolder(
	userId: string,
	currentCount: number
): Promise<boolean> {
	const tier = await getTier(userId);
	return tier !== "free" || currentCount < QUOTAS.freeFolderMax;
}

export async function assertTier(userId: string, minTier: Tier): Promise<void> {
	const tier = await getTier(userId);
	if (TIER_ORDER[tier] < TIER_ORDER[minTier]) {
		throw new Error(`Requires ${minTier} tier. Current: ${tier}`);
	}
}
