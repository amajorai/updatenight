import { describe, expect, test } from "bun:test";
import {
	ANON_QUOTAS,
	PURCHASABLE_TIERS,
	QUOTAS,
	TIER_PRICES,
	TIER_QUOTAS,
} from "./constants.ts";
import {
	FREE_LIMITS_SUMMARY,
	freePlanUpgradeReason,
	LIFETIME_CAP,
	LIFETIME_SUMMARY,
	PRICING_DESCRIPTION,
	PRICING_FAQ,
	PRICING_TIERS,
	PRO_FROM_PER_DAY,
	type PricingTier,
	planCta,
	planCtaHref,
	YEARLY_SAVING_PERCENT,
} from "./pricing-tiers.ts";

const STUDIO = /studio/i;
const V2 = /\bV2\b/;
// "US$" is the currency the page uses, so only a bare "S$" is wrong.
const BARE_SGD = /(^|[^U])S\$/;
const OLD_FAQ_CLAIMS = /~25%|\b3\/day|\b5\/day|studio|\bV2\b/i;
const OLD_FREE_LIMIT = /\b3 searches/;
const OLD_DESCRIPTION_CLAIMS = /unlimited|studio|\bV2\b/i;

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
		expect(free?.features).toContain(`${QUOTAS.freeFolderMax} library folders`);
		expect(free?.features).toContain("300 searches/day");
		expect(pro?.features).toContain("2,000 searches/day");
		expect(pro?.features).toContain(
			`${TIER_QUOTAS.pro.chatPerDay} AI chats/day`
		);
	});

	test("drops Studio and unreleased V2 lines", () => {
		expect(allText).not.toMatch(STUDIO);
		expect(allText).not.toMatch(V2);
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
		expect(answers).not.toMatch(OLD_FAQ_CLAIMS);
		expect(answers).not.toMatch(BARE_SGD);
	});
});

describe("pricing copy outside the plans", () => {
	test("the account summary repeats the Free card's limits", () => {
		expect(FREE_LIMITS_SUMMARY).toBe("300 searches/day · 5 AI chats/week");
		const free = PRICING_TIERS.find((tier) => tier.key === "free");
		for (const limit of FREE_LIMITS_SUMMARY.split(" · ")) {
			expect(free?.features).toContain(limit);
		}
	});

	test("the upgrade prompt quotes the free limit and Pro's lowest price", () => {
		const reason = freePlanUpgradeReason();
		expect(reason).toBe(
			"Free plan: 300 searches per day. Pro gives 2,000 from US$0.27/day, billed yearly."
		);
		expect(reason).toContain(`US${PRO_FROM_PER_DAY}`);
		expect(reason).not.toMatch(BARE_SGD);
		expect(reason).not.toMatch(OLD_FREE_LIMIT);
	});

	test("the page description quotes Pro's limits and lowest price", () => {
		expect(PRICING_DESCRIPTION).toBe(
			"The catalog is always free. Pro raises search to 2,000 a day and adds 60 AI chats a day, from US$0.27/day."
		);
		expect(PRICING_DESCRIPTION).not.toMatch(OLD_DESCRIPTION_CLAIMS);
	});
});

describe("plan card buttons", () => {
	function card(key: PricingTier["key"]): PricingTier {
		const found = PRICING_TIERS.find((tier) => tier.key === key);
		if (!found) {
			throw new Error(`No ${key} card`);
		}
		return found;
	}
	const free = card("free");
	const pro = card("pro");

	test("signed-out visitors see each plan's own call to action", () => {
		expect(planCta(free, null)).toEqual({
			label: "Start free",
			disabled: false,
		});
		expect(planCta(pro, null)).toEqual({
			label: "Get Pro",
			disabled: false,
		});
	});

	test("the visitor's own plan is shown as current and cannot be bought", () => {
		expect(planCta(free, "free")).toEqual({
			label: "Current plan",
			disabled: true,
		});
		expect(planCta(pro, "pro")).toEqual({
			label: "Current plan",
			disabled: true,
		});
		expect(planCta(pro, "lifetime")).toEqual({
			label: "Current plan",
			disabled: true,
		});
	});

	test("free accounts are offered the upgrade to Pro", () => {
		expect(planCta(pro, "free")).toEqual({
			label: "Upgrade",
			disabled: false,
		});
	});

	test("legacy Studio and Team accounts are never offered Pro as an upgrade", () => {
		for (const legacy of ["studio", "team"]) {
			expect(planCta(pro, legacy)).toEqual({
				label: "Downgrade",
				disabled: false,
			});
		}
	});

	test("Lifetime has no way down to Free", () => {
		expect(planCta(free, "lifetime")).toEqual({
			label: "Included",
			disabled: true,
		});
	});

	test("visitors sign in first, and come back for Pro", () => {
		expect(planCtaHref(free, null, false)).toBe("/login");
		expect(planCtaHref(pro, null, false)).toBe("/login?redirect=/pricing");
	});

	test("a downgrade leads to the account page, never to a checkout", () => {
		expect(planCta(free, "pro").label).toBe("Downgrade");
		expect(planCtaHref(free, "pro", true)).toBe("/account");
		for (const legacy of ["studio", "team"]) {
			expect(planCtaHref(free, legacy, true)).toBe("/account");
			expect(planCtaHref(pro, legacy, true)).toBe("/account");
		}
	});

	test("Pro starts a checkout for a member without a paid plan", () => {
		for (const tier of ["free", "enterprise", null]) {
			expect(planCtaHref(pro, tier, true)).toBeNull();
		}
	});

	test("an unknown plan name ranks as Free", () => {
		expect(planCta(pro, "enterprise")).toEqual({
			label: "Upgrade",
			disabled: false,
		});
	});
});
