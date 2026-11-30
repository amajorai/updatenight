import { describe, expect, test } from "bun:test";
import { parseCliArgs } from "./cli.ts";
import { coversQuery, githubRepoUrl } from "./covers.ts";

describe("covers stage selection", () => {
	test("repo URLs from GitHub links", () => {
		expect(githubRepoUrl("https://github.com/acme/tool/tree/main/docs")).toBe(
			"https://github.com/acme/tool"
		);
		expect(githubRepoUrl("https://github.com/acme/tool.git")).toBe(
			"https://github.com/acme/tool"
		);
		expect(githubRepoUrl("https://github.com/orgs/acme")).toBeUndefined();
		expect(githubRepoUrl("https://acme.dev")).toBeUndefined();
	});

	test("skips checked entries unless forced; narrows to GitHub cards on request", () => {
		const normal = JSON.stringify(coversQuery({}));
		expect(normal).toContain("coverCheckedAt");
		expect(normal).not.toContain("opengraph");
		const forced = JSON.stringify(
			coversQuery({ force: true, onlyGithubCards: true })
		);
		expect(forced).not.toContain("coverCheckedAt");
		expect(forced).toContain("opengraph");
		expect(forced).toContain("pending");
	});

	test("narrows to the kinds given with --kind", () => {
		const args = parseCliArgs(["covers", "--kind", "tool,mcp"]);
		expect(args.kinds).toEqual(["tool", "mcp"]);
		const query = coversQuery({ kinds: args.kinds }) as {
			$and: Record<string, unknown>[];
		};
		expect(query.$and).toContainEqual({ kind: { $in: ["tool", "mcp"] } });
		expect(JSON.stringify(coversQuery({}))).not.toContain('"kind"');
		expect(() => parseCliArgs(["covers", "--kind", ""])).toThrow("--kind");
		expect(() => parseCliArgs(["covers", "--kind", "$where"])).toThrow(
			"--kind"
		);
	});
});
