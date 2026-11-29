import { describe, expect, it } from "bun:test";
import {
	ClickLimiter,
	countryFilter,
	decodeDealCursor,
	encodeDealCursor,
	featuredRank,
	parseDealCountry,
	toDealPublic,
} from "./deals-query.ts";

describe("deal country filter", () => {
	it("reads two-letter codes in any case and WW, nothing else", () => {
		expect(parseDealCountry(" sg ")).toBe("SG");
		expect(parseDealCountry("ww")).toBe("WW");
		expect(parseDealCountry("")).toBeUndefined();
		expect(parseDealCountry("SGP")).toBeUndefined();
		expect(parseDealCountry("S1")).toBeUndefined();
	});

	it("adds worldwide deals to a country, and WW alone to WW", () => {
		expect(countryFilter("SG")).toEqual({ countries: { $in: ["SG", "WW"] } });
		expect(countryFilter("WW")).toEqual({ countries: { $in: ["WW"] } });
		expect(countryFilter()).toEqual({});
	});
});

describe("featured order", () => {
	it("ranks hero, pass, featured, then the rest", () => {
		expect(featuredRank("hero")).toBeLessThan(featuredRank("pass"));
		expect(featuredRank("pass")).toBeLessThan(featuredRank("featured"));
		expect(featuredRank("featured")).toBeLessThan(featuredRank("none"));
		expect(featuredRank(undefined)).toBe(featuredRank("none"));
		expect(featuredRank("unknown-tier")).toBe(featuredRank("none"));
	});
});

describe("deal cursor", () => {
	it("round trips an offset and refuses anything else", () => {
		expect(decodeDealCursor(encodeDealCursor(48))).toBe(48);
		expect(decodeDealCursor(undefined)).toBe(0);
		expect(decodeDealCursor("garbage")).toBeUndefined();
		expect(decodeDealCursor(encodeDealCursor(10_001))).toBeUndefined();
		expect(
			decodeDealCursor(Buffer.from("o:-5").toString("base64url"))
		).toBeUndefined();
	});
});

describe("toDealPublic", () => {
	it("keeps public fields only and turns ids into strings", () => {
		const id = { toString: () => "d1" };
		const campaignId = { toString: () => "c1" };
		const deal = toDealPublic({
			_id: id,
			campaignId,
			merchantName: "M",
			headline: "H",
			featured: undefined,
			source: "owner",
			clicks: 3,
			rejectedAt: new Date(),
		});
		expect(deal).toEqual({
			_id: "d1",
			campaignId: "c1",
			merchantName: "M",
			headline: "H",
			featured: "none",
		} as never);
	});
});

describe("ClickLimiter", () => {
	it("admits one click per visitor and deal per window", () => {
		const limiter = new ClickLimiter(1000, 100);
		expect(limiter.admit("a", "d1", 0)).toBe(true);
		expect(limiter.admit("a", "d1", 999)).toBe(false);
		expect(limiter.admit("a", "d2", 999)).toBe(true);
		expect(limiter.admit("b", "d1", 999)).toBe(true);
		expect(limiter.admit("a", "d1", 1000)).toBe(true);
	});

	it("stops counting when its memory is full of fresh clicks, and recovers", () => {
		const limiter = new ClickLimiter(1000, 2);
		expect(limiter.admit("a", "d", 0)).toBe(true);
		expect(limiter.admit("b", "d", 0)).toBe(true);
		expect(limiter.admit("c", "d", 10)).toBe(false);
		expect(limiter.admit("c", "d", 1000)).toBe(true);
	});
});
