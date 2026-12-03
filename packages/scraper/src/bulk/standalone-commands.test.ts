import { describe, expect, test } from "bun:test";
import {
	parseOutletArgs,
	runStandaloneCommand,
} from "./standalone-commands.ts";

describe("parseOutletArgs", () => {
	test("reads --dry-run and --limit N in any order", () => {
		expect(parseOutletArgs([])).toEqual({});
		expect(parseOutletArgs(["--limit", "25", "--dry-run"])).toEqual({
			dryRun: true,
			limit: 25,
		});
	});

	test("refuses a missing or bad number and unknown flags", () => {
		expect(() => parseOutletArgs(["--limit"])).toThrow(
			"--limit needs a positive whole number"
		);
		expect(() => parseOutletArgs(["--limit", "0"])).toThrow();
		expect(() => parseOutletArgs(["--limit", "2.5"])).toThrow();
		expect(() => parseOutletArgs(["--force"])).toThrow(
			"Unknown flag for outlets: --force"
		);
	});
});

test("every other command is left to the main command line", async () => {
	expect(await runStandaloneCommand(["news"])).toBeNull();
	expect(await runStandaloneCommand([])).toBeNull();
});
