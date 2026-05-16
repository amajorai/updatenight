import { QUOTAS } from "@updatenight/config";
import type { Tier } from "@updatenight/types";

const TIER_ORDER: Record<Tier, number> = {
	free: 0,
	pro: 1,
	studio: 2,
	team: 3,
	lifetime: 4,
};

export async function getTier(userId: string): Promise<Tier> {
	const { Subscription } = await import("@updatenight/db");
	const sub = (await Subscription.findOne({
		userId,
		status: "active",
	}).lean()) as { tier: Tier; expiresAt?: Date } | null;
	if (!sub) {
		return "free";
	}
	if (sub.expiresAt && sub.expiresAt < new Date()) {
		return "free";
	}
	return sub.tier;
}

export function canSearch(_userId: string): boolean {
	return true;
}

export async function canSave(
	userId: string,
	currentCount: number
): Promise<boolean> {
	const tier = await getTier(userId);
	if (tier !== "free") {
		return true;
	}
	return currentCount < QUOTAS.freeSaveMax;
}

export async function assertTier(userId: string, minTier: Tier): Promise<void> {
	const tier = await getTier(userId);
	if (TIER_ORDER[tier] < TIER_ORDER[minTier]) {
		throw new Error(`Requires ${minTier} tier. Current: ${tier}`);
	}
}
