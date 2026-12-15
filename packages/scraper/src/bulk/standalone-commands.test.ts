import { describe, expect, test } from "bun:test";
import {
	parseFailuresArgs,
	parseSweepArgs,
	runStandaloneCommand,
} from "./standalone-commands.ts";

describe("parseSweepArgs", () => {
	test("reads --dry-run and --limit N in any order", () => {
		expect(parseSweepArgs("outlets", [])).toEqual({});
		expect(parseSweepArgs("makers", ["--limit", "25", "--dry-run"])).toEqual({
			dryRun: true,
			limit: 25,
		});
	});

	test("refuses a missing or bad number and unknown flags", () => {
		expect(() => parseSweepArgs("outlets", ["--limit"])).toThrow(
			"--limit needs a positive whole number"
		);
		expect(() => parseSweepArgs("outlets", ["--limit", "0"])).toThrow();
		expect(() => parseSweepArgs("makers", ["--limit", "2.5"])).toThrow();
		expect(() => parseSweepArgs("outlets", ["--force"])).toThrow(
			"Unknown flag for outlets: --force"
		);
		expect(() => parseSweepArgs("makers", ["--force"])).toThrow(
			"Unknown flag for makers: --force"
		);
	});
});

test("every other command is left to the main command line", async () => {
	expect(await runStandaloneCommand(["news"])).toBeNull();
	expect(await runStandaloneCommand([])).toBeNull();
	expect(await runStandaloneCommand(["toString"])).toBeNull();
});

test("a bad flag of a sweep stops before it touches the database", async () => {
	await expect(runStandaloneCommand(["makers", "--force"])).rejects.toThrow(
		"Unknown flag for makers: --force"
	);
});

test("failures reads only --resolve and refuses other flags before the database", async () => {
	expect(parseFailuresArgs([])).toBe(false);
	expect(parseFailuresArgs(["--resolve"])).toBe(true);
	expect(() => parseFailuresArgs(["--dry-run"])).toThrow(
		"Unknown flag for failures: --dry-run"
	);
	await expect(runStandaloneCommand(["failures", "--force"])).rejects.toThrow(
		"Unknown flag for failures: --force"
	);
});
