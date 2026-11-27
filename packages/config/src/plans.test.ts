import { describe, expect, it } from "bun:test";
import {
	ANON_QUOTAS,
	isPlanTier,
	PURCHASABLE_TIERS,
	QUOTAS,
	SPONSORSHIP_TIERS,
	TIER_PRICES,
	TIER_QUOTAS,
	tierQuota,
} from "./constants.ts";
import {
	isSubscriptionCurrentlyActive,
	tierOfSubscription,
} from "./subscription.ts";

describe("plan limits", () => {
	it("gives free accounts open search and a small weekly chat trial", () => {
		expect(TIER_QUOTAS.free).toMatchObject({
			searchPerDay: 300,
			chatPerDay: null,
			chatPerWeek: 5,
		});
	});

	it("gives Pro and Lifetime the same paid limits", () => {
		const paid = { searchPerDay: 2000, chatPerDay: 60, chatPerWeek: 300 };
		expect(TIER_QUOTAS.pro).toMatchObject(paid);
		expect(TIER_QUOTAS.lifetime).toMatchObject(paid);
	});

	it("never puts a legacy plan below Pro", () => {
		for (const tier of ["studio", "team"] as const) {
			expect(TIER_QUOTAS[tier].searchPerDay).toBeGreaterThanOrEqual(
				TIER_QUOTAS.pro.searchPerDay
			);
			expect(TIER_QUOTAS[tier].chatPerDay).toBeGreaterThanOrEqual(
				TIER_QUOTAS.pro.chatPerDay
			);
			expect(TIER_QUOTAS[tier].chatPerWeek).toBeGreaterThanOrEqual(
				TIER_QUOTAS.pro.chatPerWeek
			);
		}
	});

	it("gives every paid plan more than the free plan", () => {
		for (const tier of ["pro", "lifetime", "studio", "team"] as const) {
			expect(TIER_QUOTAS[tier].searchPerDay).toBeGreaterThan(
				TIER_QUOTAS.free.searchPerDay
			);
			expect(TIER_QUOTAS[tier].chatPerWeek).toBeGreaterThan(
				TIER_QUOTAS.free.chatPerWeek
			);
		}
	});

	it("falls back to the free limits for anything that is not a plan", () => {
		for (const value of [
			"enterprise",
			"PRO",
			"pro ",
			"",
			"__proto__",
			"constructor",
			"toString",
			"hasOwnProperty",
			undefined,
			null,
			1,
			{ tier: "pro" },
			["pro"],
		]) {
			expect(isPlanTier(value)).toBe(false);
			expect(tierQuota(value)).toBe(TIER_QUOTAS.free);
		}
		expect(tierQuota("pro")).toBe(TIER_QUOTAS.pro);
	});

	it("sells only Pro and Lifetime", () => {
		expect([...PURCHASABLE_TIERS]).toEqual(["pro", "lifetime"]);
		expect(TIER_PRICES.pro).toMatchObject({ monthly: 9, yearly: 99 });
		expect(TIER_PRICES.foundingLifetime.oneTime).toBe(149);
		expect(TIER_PRICES.fastTrack.oneTime).toBe(19);
		expect("projectPack" in TIER_PRICES).toBe(false);
	});

	it("limits visitors per address and by one shared daily budget", () => {
		expect(ANON_QUOTAS).toEqual({
			searchPerHourPerIp: 60,
			uncachedEmbeddingsPerDay: 20_000,
		});
		expect(QUOTAS.freeFolderMax).toBe(3);
		// Saves are not limited on any plan.
		expect("freeSaveMax" in QUOTAS).toBe(false);
	});
});

describe("sponsorship tiers", () => {
	it("keeps the stored slot keys and carries the new names and prices", () => {
		expect(Object.keys(SPONSORSHIP_TIERS).sort()).toEqual([
			"newsletter",
			"platinum",
			"spotlight",
			"starter",
		]);
		expect(SPONSORSHIP_TIERS.spotlight).toMatchObject({
			name: "Featured listing",
			price: 99,
			recurring: false,
			durationDays: 30,
		});
		expect(SPONSORSHIP_TIERS.starter).toMatchObject({
			name: "Category sponsor",
			monthlyPrice: 199,
			maxSlots: 5,
			perKind: true,
		});
		expect(SPONSORSHIP_TIERS.platinum).toMatchObject({
			name: "Homepage sponsor",
			monthlyPrice: 499,
			maxSlots: 1,
		});
	});

	it("hides the newsletter tier and nothing else", () => {
		const hidden = Object.values(SPONSORSHIP_TIERS)
			.filter((tier) => tier.hidden)
			.map((tier) => tier.slot);
		expect(hidden).toEqual(["newsletter"]);
	});
});

describe("plan of a stored subscription", () => {
	const now = Date.parse("2026-11-27T12:00:00.000Z");
	const later = new Date(now + 60_000);
	const earlier = new Date(now - 60_000);

	it("is free without a subscription", () => {
		expect(tierOfSubscription(null, now)).toBe("free");
		expect(tierOfSubscription(undefined, now)).toBe("free");
		expect(tierOfSubscription({}, now)).toBe("free");
	});

	it("is the stored plan while the subscription runs", () => {
		expect(tierOfSubscription({ tier: "pro", status: "active" }, now)).toBe(
			"pro"
		);
		expect(
			tierOfSubscription(
				{ tier: "studio", status: "active", currentPeriodEnd: later },
				now
			)
		).toBe("studio");
		expect(
			tierOfSubscription(
				{ tier: "lifetime", status: "active", expiresAt: null },
				now
			)
		).toBe("lifetime");
	});

	it("is free once the pack has expired or the paid period has ended", () => {
		expect(
			tierOfSubscription(
				{ tier: "pro", status: "active", expiresAt: earlier },
				now
			)
		).toBe("free");
		expect(
			tierOfSubscription(
				{ tier: "pro", status: "active", currentPeriodEnd: earlier },
				now
			)
		).toBe("free");
		expect(
			tierOfSubscription(
				{
					tier: "team",
					status: "active",
					expiresAt: later,
					currentPeriodEnd: earlier.toISOString(),
				},
				now
			)
		).toBe("free");
	});

	it("is free for every status other than active", () => {
		for (const status of ["canceled", "expired", "past_due", "", "ACTIVE"]) {
			expect(tierOfSubscription({ tier: "pro", status }, now)).toBe("free");
		}
		expect(tierOfSubscription({ tier: "pro" }, now)).toBe("free");
	});

	it("is free for a plan name it does not know and for an unreadable date", () => {
		for (const tier of ["enterprise", "__proto__", "constructor", "", "Pro"]) {
			expect(tierOfSubscription({ tier, status: "active" }, now)).toBe("free");
		}
		expect(tierOfSubscription({ status: "active" }, now)).toBe("free");
		expect(
			isSubscriptionCurrentlyActive(
				{ status: "active", expiresAt: "not a date" },
				now
			)
		).toBe(false);
		expect(
			tierOfSubscription(
				{ tier: "pro", status: "active", currentPeriodEnd: "not a date" },
				now
			)
		).toBe("free");
	});
});
