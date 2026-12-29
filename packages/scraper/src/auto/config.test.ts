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

describe("loadAutoSettings channels", () => {
	test("reads no channel unless AUTO_SCRAPE_CHANNELS names it", () => {
		expect(loadAutoSettings({}).channels).toEqual([]);
		expect(
			loadAutoSettings({ AUTO_SCRAPE_CHANNELS: " github, telegram,github " })
				.channels
		).toEqual(["telegram", "github"]);
	});

	test("an unknown channel is refused", () => {
		expect(() =>
			loadAutoSettings({ AUTO_SCRAPE_CHANNELS: "telegram,slack" })
		).toThrow(AutoConfigError);
	});
});

describe("loadAutoSettings compile", () => {
	test("is off unless AUTO_SCRAPE_COMPILE is true", () => {
		const perDay = (env: Record<string, string>) =>
			loadAutoSettings(env).compilePerDay;
		expect(perDay({})).toBe(0);
		expect(perDay({ AUTO_SCRAPE_COMPILE_PER_DAY: "8" })).toBe(0);
		expect(perDay({ AUTO_SCRAPE_COMPILE: "false" })).toBe(0);
		expect(perDay({ AUTO_SCRAPE_COMPILE: "true" })).toBe(4);
		expect(
			perDay({ AUTO_SCRAPE_COMPILE: "true", AUTO_SCRAPE_COMPILE_PER_DAY: "8" })
		).toBe(8);
	});

	test("a wrong value is refused", () => {
		for (const env of [
			{ AUTO_SCRAPE_COMPILE: "yes" },
			{ AUTO_SCRAPE_COMPILE_PER_DAY: "0" },
			{ AUTO_SCRAPE_COMPILE_PER_DAY: "25" },
		]) {
			expect(() => loadAutoSettings(env)).toThrow(AutoConfigError);
		}
	});
});
