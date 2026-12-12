import { describe, expect, test } from "bun:test";
import { adsEnabled, adsFlagOn } from "./ads.ts";

describe("the advertising switch", () => {
	test("is off when unset or set to anything but true or 1", () => {
		for (const value of [undefined, "", "0", "false", "yes", "TRUE", " 1"]) {
			expect(adsFlagOn(value)).toBe(false);
		}
	});

	test("is on for true or 1", () => {
		expect(adsFlagOn("true")).toBe(true);
		expect(adsFlagOn("1")).toBe(true);
	});

	test("the server takes either setting name", () => {
		expect(adsEnabled({})).toBe(false);
		expect(adsEnabled({ ADS_ENABLED: "true" })).toBe(true);
		expect(adsEnabled({ NEXT_PUBLIC_ADS_ENABLED: "1" })).toBe(true);
		expect(adsEnabled({ ADS_ENABLED: "false" })).toBe(false);
	});
});
