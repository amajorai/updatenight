import { describe, expect, test } from "bun:test";
import { FakeCollection } from "./fake-store.ts";
import { runRepoLinks } from "./repo-links.ts";

const REPO = "https://github.com/acme/ui";

function entries(...links: Array<string | undefined>) {
	const Entry = new FakeCollection("entry");
	const ids = links.map((repoUrl, index) =>
		Entry.seed({
			kind: "tool",
			slug: `tool-${index}`,
			status: "published",
			...(repoUrl === undefined ? {} : { repoUrl }),
			github: { checkedAt: new Date(0), stars: 5 },
		})
	);
	const lines: string[] = [];
	const run = (options: { limit?: number; write?: boolean }) =>
		runRepoLinks(Entry, options, (line) => lines.push(line));
	return { Entry, ids, lines, run };
}

describe("repo-links", () => {
	test("only reports without --write", async () => {
		const { Entry, lines, run } = entries(REPO, `${REPO} (a guess)`);
		expect(await run({})).toEqual({
			broken: 1,
			errors: 0,
			removed: 0,
			repaired: 0,
		});
		expect(Entry.updates).toEqual([]);
		expect(lines[0]).toBe(
			`repo-links (dry run): tool/tool-1 "${REPO} (a guess)" -> none`
		);
	});

	test("--write repairs or takes off a broken link, once", async () => {
		const { Entry, ids, run } = entries(
			`${REPO}, ${REPO}.git`,
			"https://github.com/acme",
			`${REPO}/tree/main/skills/a`,
			undefined
		);
		expect(await run({ write: true })).toMatchObject({
			broken: 2,
			removed: 1,
			repaired: 1,
		});
		expect(Entry.byId(ids[0])).toMatchObject({
			repoUrl: REPO,
			github: { stars: 5 },
		});
		expect(Entry.byId(ids[0])?.github).not.toHaveProperty("checkedAt");
		expect(Entry.byId(ids[1])).not.toHaveProperty("repoUrl");
		expect(Entry.byId(ids[1])).not.toHaveProperty("github");
		expect(Entry.byId(ids[2])?.repoUrl).toBe(`${REPO}/tree/main/skills/a`);
		expect(await run({ write: true })).toMatchObject({ broken: 0 });
	});

	test("stops at --limit", async () => {
		const { run } = entries(`${REPO}/issues`, `${REPO}/releases`);
		expect(await run({ limit: 1, write: true })).toMatchObject({
			broken: 2,
			repaired: 1,
		});
	});
});
