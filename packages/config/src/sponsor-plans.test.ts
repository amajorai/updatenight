import { describe, expect, test } from "bun:test";
import { SPONSORSHIP_TIERS } from "./constants.ts";
import { DEAL_SLOTS } from "./deals.ts";
import {
	firstOpenKind,
	needsEntry,
	placesLeft,
	SPONSOR_FAQ,
	SPONSOR_PLANS,
	sponsorCheckoutBody,
	sponsorPriceText,
} from "./sponsor-plans.ts";

// A made-up count such as "10,000+".
const ROUNDED_COUNT = /\d[\d,]*\+/;

describe("the placements that show an entry", () => {
	test("are the category place and the featured listing", () => {
		expect(Object.keys(SPONSORSHIP_TIERS).filter(needsEntry)).toEqual([
			"starter",
			"spotlight",
		]);
	});

	test("are never a deal slot or a name that is not a placement", () => {
		for (const slot of [...DEAL_SLOTS, "toString", "", null, undefined, 1]) {
			expect(needsEntry(slot)).toBe(false);
		}
	});
});

describe("the plans on the advertise pages", () => {
	test("are the three on sale, cheapest first, at the decided prices", () => {
		expect(
			SPONSOR_PLANS.map(({ name, period, price, slot }) => ({
				name,
				period,
				price,
				slot,
			}))
		).toEqual([
			{
				slot: "spotlight",
				name: "Featured listing",
				price: "$99",
				period: " once",
			},
			{
				slot: "starter",
				name: "Category sponsor",
				price: "$199",
				period: "/mo",
			},
			{
				slot: "platinum",
				name: "Homepage sponsor",
				price: "$499",
				period: "/mo",
			},
		]);
	});

	test("never show or sell the hidden newsletter placement", () => {
		expect(SPONSORSHIP_TIERS.newsletter.hidden).toBe(true);
		expect(SPONSOR_PLANS.some((plan) => plan.slot === "newsletter")).toBe(
			false
		);
		const copy = JSON.stringify([SPONSOR_PLANS, SPONSOR_FAQ]).toLowerCase();
		expect(copy).not.toContain("newsletter");
	});

	test("take every price from the tiers", () => {
		expect(sponsorPriceText("spotlight")).toBe("$99 once");
		expect(sponsorPriceText("starter")).toBe("$199 per month");
		expect(sponsorPriceText("platinum")).toBe("$499 per month");
		for (const plan of SPONSOR_PLANS) {
			expect(plan.priceText).toBe(sponsorPriceText(plan.slot));
		}
	});

	test("use no em dashes and no made-up audience numbers", () => {
		const copy = JSON.stringify([SPONSOR_PLANS, SPONSOR_FAQ]);
		expect(copy).not.toContain("—");
		expect(copy).not.toMatch(ROUNDED_COUNT);
	});
});

describe("the checkout of a placement", () => {
	test("sends the kind only for the placement sold per kind", () => {
		expect(sponsorCheckoutBody("starter", "mcp")).toEqual({
			slot: "starter",
			kind: "mcp",
		});
		expect(sponsorCheckoutBody("platinum", "mcp")).toEqual({
			slot: "platinum",
		});
		expect(sponsorCheckoutBody("spotlight")).toEqual({ slot: "spotlight" });
	});
});

describe("places left", () => {
	const starter = {
		maxSlots: 5,
		activeCount: 7,
		available: true,
		byKind: {
			tool: { activeCount: 5, available: false },
			skill: { activeCount: 2, available: true },
			mcp: { activeCount: 0, available: true },
		},
	};

	test("are counted for the kind picked", () => {
		expect(placesLeft(starter, "tool")).toEqual({
			available: false,
			label: "Sold out",
		});
		expect(placesLeft(starter, "skill")).toEqual({
			available: true,
			label: "3 places left",
		});
	});

	test("say one place in the singular", () => {
		expect(
			placesLeft({ maxSlots: 1, activeCount: 0, available: true })
		).toEqual({ available: true, label: "1 place left" });
		expect(
			placesLeft({ maxSlots: 1, activeCount: 1, available: false })
		).toEqual({ available: false, label: "Sold out" });
	});

	test("are not shown without a limit or without the counts", () => {
		expect(
			placesLeft({ maxSlots: null, activeCount: 4, available: true })
		).toBeNull();
		expect(placesLeft(undefined)).toBeNull();
	});

	test("the first kind with a place is picked first", () => {
		expect(firstOpenKind(starter)).toBe("skill");
		expect(firstOpenKind(undefined)).toBe("tool");
	});
});
