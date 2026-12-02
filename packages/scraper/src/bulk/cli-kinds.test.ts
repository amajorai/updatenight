import { describe, expect, test } from "bun:test";
import { parseCliArgs } from "./cli.ts";
import { AUTO_KINDS, BULK_ALL_DEFAULT_KINDS, BULK_KINDS } from "./job.ts";

describe("--kind for the AI stages", () => {
	test("bulk all leaves the auto scrape's feed and trending rows alone by default", () => {
		expect([...BULK_ALL_DEFAULT_KINDS]).toEqual([
			"discord",
			"telegram",
			"github",
		]);
		for (const kind of AUTO_KINDS) {
			expect(BULK_ALL_DEFAULT_KINDS).not.toContain(kind);
		}
		expect(parseCliArgs(["all"]).shareKinds).toBeUndefined();
	});

	test("a comma list or all picks the share kinds of all, triage, extract and news", () => {
		expect(
			parseCliArgs(["all", "--kind", "discord,github"]).shareKinds
		).toEqual(["discord", "github"]);
		expect(parseCliArgs(["all", "--kind", "all"]).shareKinds).toEqual([
			...BULK_KINDS,
		]);
		for (const command of ["triage", "extract", "news"]) {
			expect(parseCliArgs([command, "--kind", "feed"]).shareKinds).toEqual([
				"feed",
			]);
		}
	});

	test("an unknown or empty kind is refused", () => {
		expect(() => parseCliArgs(["all", "--kind", "rss"])).toThrow(
			"--kind needs a comma list of"
		);
		expect(() => parseCliArgs(["all", "--kind"])).toThrow(
			"--kind needs a comma list of"
		);
	});

	test("covers keeps --kind for entry kinds", () => {
		const args = parseCliArgs(["covers", "--kind", "tool,skill"]);
		expect(args.kinds).toEqual(["tool", "skill"]);
		expect(args.shareKinds).toBeUndefined();
	});
});
