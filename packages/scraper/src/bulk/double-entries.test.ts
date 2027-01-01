import { describe, expect, test } from "bun:test";
import { parseNamedMerges } from "@updatenight/db/dedupe-named";
import type { PlanEntry } from "@updatenight/db/dedupe-plan";
import {
	type DoubleEntryStore,
	type EntryUses,
	runDoubleEntries,
} from "./double-entries.ts";

const REPO = "https://github.com/papra-hq/papra";

function entry(slug: string, fields: Partial<PlanEntry>): PlanEntry {
	return {
		_id: `id-${slug}`,
		description: "Keeps your documents in order.",
		kind: "tool",
		name: "Papra",
		slug,
		status: "published",
		...fields,
	};
}

function run(
	options: { merge?: string; write?: boolean },
	uses: Record<string, EntryUses> = {}
) {
	const calls: string[] = [];
	const lines: string[] = [];
	const store: DoubleEntryStore = {
		entries: () =>
			Promise.resolve([
				entry("papra", { homepageUrl: "https://papra.app" }),
				entry("papra-a1", {
					homepageUrl: "https://papra.app",
					repoUrl: REPO,
					viewCount: 9,
				}),
				entry("other", { homepageUrl: "https://other.dev", name: "Other" }),
				entry("other-2", { homepageUrl: "https://other.dev", name: "Other" }),
			]),
		fill: (keep, fill) => {
			calls.push(`fill ${keep.slug} ${JSON.stringify(fill)}`);
			return Promise.resolve();
		},
		merge: ({ archive, keep }) => {
			calls.push(`${keep.slug} <- ${archive.map(({ slug }) => slug)}`);
			return Promise.resolve(archive.length);
		},
		usesOf: (id) => Promise.resolve(uses[id] ?? { held: 0, news: [] }),
	};
	const merges = parseNamedMerges(options.merge ?? "papra=papra-a1");
	return runDoubleEntries(store, { merges, write: options.write }, (line) =>
		lines.push(line)
	).then((result) => ({ calls, lines, result }));
}

describe("double-entries", () => {
	test("only reports without --write, with every old value", async () => {
		const { calls, lines, result } = await run(
			{},
			{ "id-papra-a1": { held: 0, news: ["n1"] } }
		);
		expect(result).toEqual({ archived: 0, merged: 0, refused: 0 });
		expect(calls).toEqual([]);
		expect(lines[0]).toBe(
			`double-entries (dry run): tool/papra <- papra-a1, takes over {"repoUrl":"${REPO}"}`
		);
		expect(lines[2]).toStartWith('  was papra-a1 {"_id":"id-papra-a1"');
		expect(lines[2]).toContain('"news":["n1"]');
		expect(lines[2]).toContain('"viewCount":9');
		expect(lines.join("\n")).not.toContain("other");
	});

	test("--write merges the named entries only", async () => {
		const { calls, result } = await run({ write: true });
		expect(result).toEqual({ archived: 1, merged: 1, refused: 0 });
		expect(calls).toEqual([
			"papra <- papra-a1",
			`fill papra {"repoUrl":"${REPO}"}`,
		]);
	});

	test("leaves a repeat that somebody saved, and a wrong name", async () => {
		const { calls, lines, result } = await run(
			{ merge: "papra=papra-a1,other=other-3", write: true },
			{ "id-papra-a1": { held: 2, news: [] } }
		);
		expect(result).toEqual({ archived: 0, merged: 0, refused: 2 });
		expect(calls).toEqual([]);
		expect(lines.join("\n")).toContain("2 saves, stacks or deals");
		expect(lines[0]).toContain("other left alone: not exactly this group");
	});
});
