import { describe, expect, test } from "bun:test";
import {
	parseDoubleEntriesArgs,
	parseFailuresArgs,
	parsePictureJobArgs,
	parseRepairArgs,
	parseStorePicturesArgs,
	parseSweepArgs,
	runStandaloneCommand,
} from "./standalone-commands.ts";

describe("the repairs of stored rows", () => {
	test("report only unless --write is given", () => {
		expect(parseRepairArgs("requeue-no-name", [])).toEqual({});
		expect(
			parseRepairArgs("requeue-no-name", ["--limit", "5", "--write"])
		).toEqual({ limit: 5, write: true });
		expect(
			parseRepairArgs("pictures", ["--external", "--slug", "honcho,manifest"])
		).toEqual({ external: true, slugs: ["honcho", "manifest"] });
	});

	test("refuse a bad flag before the database", async () => {
		await expect(
			runStandaloneCommand(["requeue-no-name", "--external"])
		).rejects.toThrow("Unknown flag for requeue-no-name: --external");
		await expect(runStandaloneCommand(["pictures", "--force"])).rejects.toThrow(
			"Unknown flag for pictures: --force"
		);
		expect(() => parseRepairArgs("pictures", ["--limit", "0"])).toThrow(
			"--limit needs a positive whole number"
		);
		expect(() => parseRepairArgs("pictures", ["--slug", "--write"])).toThrow(
			"--slug needs one slug or a comma list"
		);
	});
});

test("the entry repairs report only unless --write is given", async () => {
	expect(parseRepairArgs("entry-dates", [])).toEqual({});
	expect(parseRepairArgs("entry-texts", ["--preview"])).toEqual({
		preview: true,
	});
	for (const command of [
		"entry-codes",
		"entry-dates",
		"entry-links",
		"repo-links",
	]) {
		await expect(runStandaloneCommand([command, "--preview"])).rejects.toThrow(
			`Unknown flag for ${command}: --preview`
		);
	}
	await expect(
		runStandaloneCommand(["entry-texts", "--force"])
	).rejects.toThrow("Unknown flag for entry-texts: --force");
});

test("double-entries needs the named entries before the database", async () => {
	expect(parseDoubleEntriesArgs(["--merge", "a=a-2+a-3,b=b-2"])).toEqual({
		merges: [
			{ keep: "a", repeats: ["a-2", "a-3"] },
			{ keep: "b", repeats: ["b-2"] },
		],
		write: false,
	});
	expect(parseDoubleEntriesArgs(["--merge", "a=a-2", "--write"]).write).toBe(
		true
	);
	for (const argv of [[], ["--write"], ["--merge"], ["--merge", "--write"]]) {
		await expect(
			runStandaloneCommand(["double-entries", ...argv])
		).rejects.toThrow("--merge needs the slug that stays");
	}
	await expect(
		runStandaloneCommand(["double-entries", "--all"])
	).rejects.toThrow("Unknown flag for double-entries: --all");
});

test("store-pictures reads its flags and refuses others before the database", async () => {
	expect(parseStorePicturesArgs([])).toEqual({});
	expect(
		parseStorePicturesArgs(["--skip", "200", "--limit", "100", "--write"])
	).toEqual({ limit: 100, skip: 200, write: true });
	expect(() => parseStorePicturesArgs(["--skip"])).toThrow(
		"--skip needs a positive whole number"
	);
	await expect(
		runStandaloneCommand(["store-pictures", "--force"])
	).rejects.toThrow("Unknown flag for store-pictures: --force");
});

test("the picture backfills only count unless --write is given", async () => {
	expect(parsePictureJobArgs("replace-cards", [])).toEqual({});
	expect(
		parsePictureJobArgs("capture-previews", ["--limit", "50", "--write"])
	).toEqual({ limit: 50, write: true });
	expect(parsePictureJobArgs("replace-cards", ["--undo"])).toEqual({
		undo: true,
	});
	for (const command of ["replace-cards", "capture-previews"]) {
		await expect(runStandaloneCommand([command, "--force"])).rejects.toThrow(
			`Unknown flag for ${command}: --force`
		);
		await expect(
			runStandaloneCommand([command, "--limit", "0"])
		).rejects.toThrow("--limit needs a positive whole number");
	}
});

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
	await expect(
		runStandaloneCommand(["media-backfill", "--all"])
	).rejects.toThrow("Unknown flag for media-backfill: --all");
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

test("normalize-tags refuses unknown flags before the database", async () => {
	await expect(
		runStandaloneCommand(["normalize-tags", "--force"])
	).rejects.toThrow("Unknown flag for normalize-tags: --force");
});
