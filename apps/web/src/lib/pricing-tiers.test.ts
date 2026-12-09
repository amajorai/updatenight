import { describe, expect, test } from "bun:test";
import {
	ANON_QUOTAS,
	PURCHASABLE_TIERS,
	QUOTAS,
	TIER_PRICES,
	TIER_QUOTAS,
} from "@updatenight/config";
import {
	LIFETIME_CAP,
	LIFETIME_SUMMARY,
	PRICING_FAQ,
	PRICING_TIERS,
	PRO_FROM_PER_DAY,
	YEARLY_SAVING_PERCENT,
} from "./pricing-tiers";

const allText = PRICING_TIERS.flatMap((tier) => [
	tier.name,
	tier.description,
	tier.cta,
	tier.monthly.subtext ?? "",
	tier.yearly.subtext ?? "",
	...tier.features,
]).join("\n");

describe("pricing tiers", () => {
	test("shows Free plus only the plans sold today", () => {
		const sold = new Set<string>(["free", ...PURCHASABLE_TIERS]);
		for (const tier of PRICING_TIERS) {
			expect(sold.has(tier.key)).toBe(true);
		}
		expect(PRICING_TIERS.map((tier) => tier.key)).toEqual(["free", "pro"]);
	});

	test("charges what TIER_PRICES says", () => {
		const pro = PRICING_TIERS.find((tier) => tier.key === "pro");
		expect(pro?.monthly.price).toBe(TIER_PRICES.pro.monthly);
		expect(pro?.yearly.price).toBe(TIER_PRICES.pro.yearly);
		expect(pro?.monthly.subtext).toBe("$0.30/day");
		expect(pro?.yearly.subtext).toBe("$0.27/day · save 8%");
		expect(YEARLY_SAVING_PERCENT).toBe(8);
		expect(PRO_FROM_PER_DAY).toBe("$0.27/day");
	});

	test("lists the real limits of each plan", () => {
		const [free, pro] = PRICING_TIERS;
		expect(free?.features).toContain(
			`${TIER_QUOTAS.free.chatPerWeek} AI chats/week`
		);
		expect(free?.features).toContain(
			`${QUOTAS.freeFolderMax} library folders`
		);
		expect(free?.features).toContain("300 searches/day");
		expect(pro?.features).toContain("2,000 searches/day");
		expect(pro?.features).toContain(
			`${TIER_QUOTAS.pro.chatPerDay} AI chats/day`
		);
	});

	test("drops Studio and unreleased V2 lines", () => {
		expect(allText).not.toMatch(/studio/i);
		expect(allText).not.toMatch(/\bV2\b/);
	});

	test("describes Founding Lifetime with its real price, limits and cap", () => {
		expect(LIFETIME_CAP).toBe(QUOTAS.foundingLifetimeCap);
		expect(LIFETIME_SUMMARY).toBe(
			`$${TIER_PRICES.foundingLifetime.oneTime} one-time · Pro limits (2,000 searches/day · 60 AI chats/day) · Founding badge`
		);
	});
});

describe("pricing questions", () => {
	const answers = PRICING_FAQ.map((item) => item.a).join("\n");

	test("quote the same saving and limits as the plans", () => {
		expect(answers).toContain(
			`US$${TIER_PRICES.pro.yearly} instead of US$108 for twelve months, ${YEARLY_SAVING_PERCENT}% less`
		);
		expect(answers).toContain("60 AI chats/day instead of 5/week");
		expect(answers).toContain("2,000 searches/day instead of 300");
		expect(answers).toContain(
			`up to ${ANON_QUOTAS.searchPerHourPerIp} searches an hour`
		);
	});

	test("drop the old saving, the old limits and other currencies", () => {
		expect(answers).not.toMatch(/~25%|3\/day|5\/day|S\$|studio|\bV2\b/i);
	});
});
