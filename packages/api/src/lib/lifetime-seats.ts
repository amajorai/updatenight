import { QUOTAS } from "@updatenight/config";

export interface FoundingLifetimeSeats {
	count: number;
	limit: number;
	remaining: number;
}

/**
 * The Founding Lifetime seats sold so far and what is left of the cap. Every
 * checkout path for Lifetime asks this on the server before it goes to Polar.
 */
export async function foundingLifetimeSeats(): Promise<FoundingLifetimeSeats> {
	const { Subscription } = await import("@updatenight/db");
	const count = await Subscription.countDocuments({
		tier: "lifetime",
		status: "active",
	});
	const limit = QUOTAS.foundingLifetimeCap;
	return { count, limit, remaining: Math.max(0, limit - count) };
}

export const LIFETIME_SOLD_OUT = {
	error: "Founding Lifetime is sold out.",
	reason: "sold_out",
} as const;
