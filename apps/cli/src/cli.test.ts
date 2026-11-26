import { describe, expect, test } from "bun:test";
import { parseCliArgs } from "./cli.ts";

describe("parseCliArgs", () => {
	test("defaults to the TUI and shows help or version", () => {
		expect(parseCliArgs([])).toEqual({ command: "tui" });
		expect(parseCliArgs(["--help"])).toEqual({ command: "help" });
		expect(parseCliArgs(["-V"])).toEqual({ command: "version" });
	});

	test("parses headless search filters and offset pagination", () => {
		expect(
			parseCliArgs([
				"search",
				"vector",
				"database",
				"--type",
				"component-library",
				"--category",
				"dashboard",
				"--pricing",
				"free",
				"--limit",
				"12",
				"--offset",
				"24",
				"--json",
			]),
		).toEqual({
			command: "search",
			filters: {
				query: "vector database",
				kind: "component-library",
				category: "dashboard",
				pricing: "free",
			},
			json: true,
			limit: 12,
			pagination: { mode: "offset", offset: 24 },
			query: "vector database",
		});
	});

	test("parses detail and news commands", () => {
		expect(parseCliArgs(["entry", "mcp", "github", "--json"])).toEqual({
			command: "entry",
			kind: "mcp",
			slug: "github",
			json: true,
		});
		expect(parseCliArgs(["news", "--days", "3", "--limit", "5"])).toEqual({
			command: "news",
			days: 3,
			limit: 5,
			page: 1,
			json: false,
		});
	});

	test("parses entry file and install commands", () => {
		expect(
			parseCliArgs(["item-files", "component", "shadcn-button", "--json"]),
		).toEqual({
			command: "item-files",
			kind: "component",
			slug: "shadcn-button",
			json: true,
		});
		expect(
			parseCliArgs([
				"add",
				"component",
				"shadcn-button",
				"--cwd",
				"./web",
				"--force",
				"--dry-run",
			]),
		).toMatchObject({
			command: "add",
			directory: "./web",
			force: true,
			dryRun: true,
		});
	});

	test("parses catalog authoring and GitHub pull request commands", () => {
		expect(
			parseCliArgs([
				"catalog",
				"init",
				"tool",
				"pixel-editor",
				"--name",
				"Pixel Editor",
				"--homepage-url",
				"https://pixels.example",
				"--categories",
				"design,graphics",
			]),
		).toMatchObject({
			command: "catalog-init",
			entry: {
				kind: "tool",
				slug: "pixel-editor",
				name: "Pixel Editor",
				categories: ["design", "graphics"],
			},
		});
		expect(
			parseCliArgs(["catalog", "validate", "--manifest", "./manifest.json"]),
		).toEqual({
			command: "catalog-validate",
			manifestPath: "./manifest.json",
			json: false,
		});
		expect(
			parseCliArgs(["catalog", "publish", "--draft", "--dry-run"]),
		).toMatchObject({
			command: "catalog-publish",
			draft: true,
			dryRun: true,
		});
	});

	test("rejects conflicting pagination and invalid filters", () => {
		expect(() =>
			parseCliArgs(["search", "ui", "--page", "2", "--offset", "4"]),
		).toThrow("Use either --offset or --page");
		expect(() =>
			parseCliArgs(["search", "ui", "--kind", "not-a-kind"]),
		).toThrow("--kind must be one of");
		expect(() => parseCliArgs(["news", "--limit", "0"])).toThrow(
			"--limit must be between",
		);
		expect(() => parseCliArgs(["entry", "mcp"])).toThrow(
			"expects 2 positional",
		);
	});
});
