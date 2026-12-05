import { describe, expect, test } from "bun:test";
import { AutoConfigError, loadAutoSettings } from "./config.ts";

describe("loadAutoSettings makers sweep", () => {
	test("is off unless AUTO_SCRAPE_MAKERS_SWEEP is true", () => {
		expect(loadAutoSettings({}).makersSweep).toBe(false);
		expect(
			loadAutoSettings({ AUTO_SCRAPE_MAKERS_SWEEP: "false" }).makersSweep
		).toBe(false);
		expect(
			loadAutoSettings({ AUTO_SCRAPE_MAKERS_SWEEP: "true" }).makersSweep
		).toBe(true);
	});

	test("a value other than true or false is refused", () => {
		expect(() => loadAutoSettings({ AUTO_SCRAPE_MAKERS_SWEEP: "yes" })).toThrow(
			AutoConfigError
		);
	});
});
