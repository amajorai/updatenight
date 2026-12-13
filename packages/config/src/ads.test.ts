import { describe, expect, test } from "bun:test";
import { adsEnabled, adsFlagOn } from "./ads.ts";

describe("the advertising switch", () => {
	test("is on when unset, blank or set to anything but an off value", () => {
		for (const value of [undefined, "", "  ", "true", "1", "yes", "TRUE"]) {
			expect(adsFlagOn(value)).toBe(true);
		}
	});

	test("is off for false, 0 or off", () => {
		for (const value of ["false", "0", "off", "FALSE", " false ", "Off"]) {
			expect(adsFlagOn(value)).toBe(false);
		}
	});

	test("the server is on by default and takes either setting name", () => {
		expect(adsEnabled({})).toBe(true);
		expect(adsEnabled({ ADS_ENABLED: "true" })).toBe(true);
		expect(adsEnabled({ ADS_ENABLED: "false" })).toBe(false);
		expect(adsEnabled({ NEXT_PUBLIC_ADS_ENABLED: "0" })).toBe(false);
		expect(
			adsEnabled({ ADS_ENABLED: "", NEXT_PUBLIC_ADS_ENABLED: "false" })
		).toBe(false);
	});

	test("the server's own setting wins over the web one", () => {
		expect(
			adsEnabled({ ADS_ENABLED: "true", NEXT_PUBLIC_ADS_ENABLED: "false" })
		).toBe(true);
		expect(
			adsEnabled({ ADS_ENABLED: "false", NEXT_PUBLIC_ADS_ENABLED: "true" })
		).toBe(false);
	});
});
