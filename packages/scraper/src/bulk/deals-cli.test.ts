import { describe, expect, it } from "bun:test";
import { parseCliArgs } from "./cli.ts";

describe("deals command line", () => {
	it("reads the deals and deal-contacts flags", () => {
		expect(
			parseCliArgs([
				"deals",
				"--campaign",
				"12-12-2026",
				"--limit",
				"200",
				"--concurrency",
				"3",
				"--dry-run",
				"--no-ai",
			])
		).toMatchObject({
			command: "deals",
			campaign: "12-12-2026",
			limit: 200,
			concurrency: 3,
			dryRun: true,
			noAi: true,
		});
		expect(parseCliArgs(["deal-contacts", "--limit", "5"])).toMatchObject({
			command: "deal-contacts",
			limit: 5,
			noAi: false,
		});
	});

	it("needs a campaign slug for deals", () => {
		expect(() => parseCliArgs(["deals"])).toThrow(
			"deals needs --campaign <slug>"
		);
		expect(() => parseCliArgs(["deals", "--campaign", "$where"])).toThrow(
			"--campaign needs a campaign slug"
		);
	});
});
