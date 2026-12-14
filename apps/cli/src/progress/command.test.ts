import { describe, expect, test } from "bun:test";
import { parseCliArgs } from "../cli.ts";

describe("un progress arguments", () => {
	test("defaults to today, this folder and token use", () => {
		expect(parseCliArgs(["progress"])).toEqual({
			command: "progress",
			days: 1,
			directory: ".",
			json: false,
			project: null,
			save: false,
			usage: true,
		});
	});

	test("reads every option", () => {
		expect(
			parseCliArgs([
				"progress",
				"-d",
				"7",
				"--project",
				" Billing app ",
				"--cwd",
				"../billing",
				"--no-usage",
				"--save",
			]),
		).toEqual({
			command: "progress",
			days: 7,
			directory: "../billing",
			json: false,
			project: "Billing app",
			save: true,
			usage: false,
		});
	});

	test("parses review", () => {
		expect(parseCliArgs(["progress", "review"])).toEqual({
			command: "progress-review",
		});
	});

	test("refuses bad combinations", () => {
		expect(() => parseCliArgs(["progress", "--json", "--save"])).toThrow(
			"either --json or --save",
		);
		expect(() => parseCliArgs(["progress", "--days", "31"])).toThrow();
		expect(() => parseCliArgs(["progress", "review", "--json"])).toThrow();
		expect(() => parseCliArgs(["progress", "--yes"])).toThrow(
			"Unknown option --yes.",
		);
		expect(() => parseCliArgs(["progress", "now"])).toThrow();
	});
});
