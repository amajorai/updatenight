import { describe, expect, it } from "bun:test";
import {
	DEAL_SLOT_SGD_ENABLED,
	DEAL_SLOT_TIERS,
	DEAL_SLOTS,
	dealPositionsBelow,
	dealsCheckoutEnabled,
	fullHeroCountry,
	isDealSlot,
} from "./deals.ts";

describe("deal slots", () => {
	it("are the three slots of the plan, each with its own Polar product setting", () => {
		expect(DEAL_SLOTS).toEqual(["deal-featured", "deal-hero", "deal-pass"]);
		expect(DEAL_SLOT_TIERS["deal-featured"]).toMatchObject({
			featured: "featured",
			priceUsd: 29,
			per: "campaign",
			maxPerCountry: null,
		});
		expect(DEAL_SLOT_TIERS["deal-hero"]).toMatchObject({
			featured: "hero",
			priceUsd: 199,
			per: "campaign",
			maxPerCountry: 3,
		});
		expect(DEAL_SLOT_TIERS["deal-pass"]).toMatchObject({
			featured: "pass",
			priceUsd: 99,
			per: "year",
		});
		const settings = DEAL_SLOTS.map((slot) => DEAL_SLOT_TIERS[slot].productEnv);
		expect(new Set(settings).size).toBe(DEAL_SLOTS.length);
	});

	it("knows a deal slot from anything else", () => {
		expect(isDealSlot("deal-hero")).toBe(true);
		for (const value of ["spotlight", "hero", "", "toString", undefined, 1]) {
			expect(isDealSlot(value)).toBe(false);
		}
	});

	it("keeps the SGD prices switched off", () => {
		expect(DEAL_SLOT_SGD_ENABLED).toBe(false);
	});
});

describe("checkout switch", () => {
	it("is off unless the value is exactly true", () => {
		for (const value of [
			undefined,
			"",
			"1",
			"yes",
			"TRUE",
			"True",
			" true",
			"on",
			"false",
		]) {
			expect(dealsCheckoutEnabled({ DEALS_CHECKOUT_ENABLED: value })).toBe(
				false
			);
		}
		expect(dealsCheckoutEnabled({})).toBe(false);
		expect(dealsCheckoutEnabled({ DEALS_CHECKOUT_ENABLED: "true" })).toBe(true);
	});
});

describe("hero slots per country", () => {
	const MAX = 3;

	it("fits while a country has fewer than three", () => {
		expect(fullHeroCountry([], ["SG"], MAX)).toBeNull();
		expect(fullHeroCountry([["SG"], ["SG"]], ["SG"], MAX)).toBeNull();
		expect(fullHeroCountry([["SG"], ["SG"], ["MY"]], ["MY"], MAX)).toBeNull();
	});

	it("names the country that is full", () => {
		expect(fullHeroCountry([["SG"], ["SG"], ["SG"]], ["SG"], MAX)).toBe("SG");
		expect(
			fullHeroCountry([["SG"], ["SG"], ["SG", "MY"]], ["MY", "SG"], MAX)
		).toBe("SG");
		// Another country still has room.
		expect(fullHeroCountry([["SG"], ["SG"], ["SG"]], ["MY"], MAX)).toBeNull();
	});

	it("counts worldwide heroes in every country", () => {
		expect(fullHeroCountry([["WW"], ["SG"], ["SG"]], ["SG"], MAX)).toBe("SG");
		expect(fullHeroCountry([["WW"], ["WW"], ["WW"]], ["TH"], MAX)).toBe("TH");
		expect(fullHeroCountry([["WW"], ["SG"]], ["SG"], MAX)).toBeNull();
	});

	it("gives a worldwide hero a slot only when every country has room", () => {
		expect(fullHeroCountry([["SG"], ["MY"]], ["WW"], MAX)).toBeNull();
		expect(fullHeroCountry([["SG"], ["SG"], ["SG"]], ["WW"], MAX)).toBe("SG");
		expect(fullHeroCountry([["WW"], ["WW"], ["WW"]], ["WW"], MAX)).toBe("WW");
		// No countries on a deal means worldwide.
		expect(fullHeroCountry([["SG"], ["SG"], ["SG"]], [], MAX)).toBe("SG");
	});
});

describe("positions a paid slot may replace", () => {
	it("only replaces lower positions", () => {
		expect(dealPositionsBelow("deal-featured")).toEqual(["none"]);
		expect(dealPositionsBelow("deal-pass")).toEqual(["none", "featured"]);
		expect(dealPositionsBelow("deal-hero")).toEqual([
			"none",
			"featured",
			"pass",
		]);
	});
});
