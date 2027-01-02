import { describe, expect, test } from "bun:test";
import { parseNamedMerges } from "@updatenight/db/dedupe-named";
import type { PlanEntry } from "@updatenight/db/dedupe-plan";
import { type DoubleEntryStore, runDoubleEntries } from "./double-entries.ts";
import { type LibraryStore, planComponents } from "./double-libraries.ts";
import { type Pair, planUses, type Row, type Uses } from "./double-refs.ts";

const SITE = { homepageUrl: "https://paceui.com", name: "PaceUI" };

function library(slug: string, fields: Partial<PlanEntry> = {}): PlanEntry {
	return {
		_id: `id-${slug}`,
		dedupeKeys: [],
		description: "Components with motion for your pages.",
		kind: "component-library",
		slug,
		status: "published",
		...SITE,
		...fields,
	};
}

const component = (slug: string, of: string, fields: Row = {}): Row => ({
	_id: `${of}-${slug}`,
	componentLibrarySlug: of,
	componentSlug: slug,
	kind: "component",
	parentLibraryId: `id-${of}`,
	slug: `${of}-${slug}`,
	status: "published",
	viewCount: 1,
	...fields,
});

const KEEP = library("paceui");
const REPEAT = library("paceui-2", { componentCount: 2, viewCount: 4 });
const ROWS = () => [
	component("button", "paceui"),
	component("hero", "paceui"),
	component("button", "paceui-2"),
	component("card", "paceui-2"),
];

const usesOf = (rows: Record<string, Row[]>): Uses =>
	new Map(
		Object.entries(rows).map(([name, list]) => [
			name,
			Map.groupBy(list, (row) => row.entryId ?? row.itemId),
		])
	);

interface Setup {
	entries?: PlanEntry[];
	merge?: string;
	rows?: Row[];
	uses?: Uses;
	write?: boolean;
}

async function run(setup: Setup) {
	const calls: string[] = [];
	const lines: string[] = [];
	const done = (call: string) => {
		calls.push(call);
		return Promise.resolve();
	};
	const libraries: LibraryStore = {
		archive: async (repeat, keepId) => {
			await done(`archive ${repeat.slug} -> ${keepId}`);
			return true;
		},
		change: ({ reference, update }) =>
			done(`${reference} ${JSON.stringify(update)}`),
		components: () => Promise.resolve(setup.rows ?? ROWS()),
		move: (row, to) => done(`move ${row.slug} -> ${to.slug}`),
		uses: () => Promise.resolve(setup.uses ?? new Map()),
	};
	const store: DoubleEntryStore = {
		entries: () => Promise.resolve(setup.entries ?? [KEEP, REPEAT]),
		fill: (keep) => done(`fill ${keep.slug}`),
		libraries,
		merge: () => Promise.reject(new Error("the way of the other kinds")),
		usesOf: () => Promise.reject(new Error("the way of the other kinds")),
	};
	const merges = parseNamedMerges(setup.merge ?? "paceui=paceui-2");
	const options = { merges, write: setup.write };
	const result = await runDoubleEntries(store, options, (line) =>
		lines.push(line)
	);
	return { calls, lines, result, text: lines.join("\n") };
}

const NOTHING = { archived: 0, merged: 0, refused: 0 };

describe("double-entries with a component library", () => {
	test("the report names every component and its counts, and writes nothing", async () => {
		const { calls, result, text } = await run({
			uses: usesOf({
				comments: [{ entryId: "paceui-hero" }, { entryId: "id-paceui-2" }],
				saves: [
					{ entryId: "paceui-button", userId: "ann" },
					{ entryId: "paceui-2-button", userId: "ann" },
					{ entryId: "paceui-2-button", userId: "ben" },
				],
			}),
		});
		expect(result).toEqual(NOTHING);
		expect(calls).toEqual([]);
		for (const line of [
			"on both 1: button",
			"only on a repeat, moves to paceui 1: card",
			"only on paceui 1: hero",
			"points to paceui: nothing",
			"points to paceui-2: comments 1",
			"button (both): paceui: saves 1; repeat: saves 2",
			"hero (stays): comments 1",
			"nothing points to the other 1 components",
			"points to what gets archived: comments 1, saves 2",
			"1 components move, 1 components and 1 libraries get archived, 2 writes to what points to them, 1 stay because the same person has one there",
		]) {
			expect(text).toContain(line);
		}
	});

	test("--write does the components first and the library last", async () => {
		const { calls, lines, result } = await run({ write: true });
		expect(result).toEqual({ archived: 1, merged: 1, refused: 0 });
		expect(calls).toEqual([
			"move paceui-2-card -> paceui",
			"archive paceui-2-button -> paceui-button",
			"archive paceui-2 -> id-paceui",
			"fill paceui",
		]);
		const was = lines.filter((line) => line.startsWith("  was component"));
		expect(was).toHaveLength(3);
		expect(was[0]).toContain('"parentLibraryId":"id-paceui-2"');
	});

	test("does nothing when an earlier run did it all", async () => {
		const { calls, result, text } = await run({
			entries: [
				library("paceui", {
					dedupeKeys: [
						"name:component-library:paceui@paceui.com",
						"url:component-library:https://paceui.com",
					],
				}),
				library("paceui-2", { duplicateOf: "id-paceui", status: "archived" }),
			],
			rows: [
				component("button", "paceui"),
				component("button", "paceui-2", {
					duplicateOf: "paceui-button",
					status: "archived",
				}),
			],
			write: true,
		});
		expect(text).toContain("paceui has nothing left to do");
		expect(result).toEqual(NOTHING);
		expect(calls).toEqual([]);
	});

	test("leaves a group with a doubt alone", async () => {
		const repo = (name: string) => `https://github.com/pace/${name}`;
		const archived = ROWS();
		archived[0].status = "archived";
		const doubts: [Setup, string][] = [
			[{ rows: archived }, "restore the first or archive the second: button"],
			[
				{
					uses: usesOf({
						sponsorships: [{ entryId: "paceui-2-button", status: "active" }],
					}),
				},
				"a sponsorship runs on paceui-2-button",
			],
			[
				{
					entries: [
						{ ...KEEP, repoUrl: repo("one") },
						{ ...REPEAT, repoUrl: repo("two") },
					],
				},
				"two different repositories",
			],
			[{ merge: "paceui=paceui-3" }, "left alone"],
		];
		for (const [setup, reason] of doubts) {
			const { calls, result, text } = await run({ ...setup, write: true });
			expect(text).toContain(reason);
			expect(result).toEqual({ archived: 0, merged: 0, refused: 1 });
			expect(calls).toEqual([]);
		}
	});
});

describe("planComponents", () => {
	const plan = (rows: Row[], repeats = [REPEAT]) =>
		planComponents({ keep: KEEP, repeats }, rows, new Date(0));

	test("a draft that is public in the repeat becomes public, with its texts", () => {
		const { doubles } = plan([
			component("button", "paceui", { status: "draft", tagline: "Kept" }),
			component("button", "paceui-2", { docsUrl: "/d", tagline: "Other" }),
		]);
		expect(doubles[0]?.patch).toEqual({
			$set: { docsUrl: "/d", publishedAt: new Date(0), status: "published" },
			$unset: { componentSyncNote: 1 },
		});
	});

	test("a second repeat is merged into what the first one brought", () => {
		const { doubles, moves } = plan(
			[component("card", "paceui-2"), component("card", "paceui-3")],
			[REPEAT, library("paceui-3")]
		);
		expect(moves.map(({ _id }) => _id)).toEqual(["paceui-2-card"]);
		expect(doubles.map(({ keep, repeat }) => [repeat._id, keep._id])).toEqual([
			["paceui-3-card", "paceui-2-card"],
		]);
	});
});

describe("planUses", () => {
	const place = (id: string) => ({ href: `/libraries/${id}`, id, slug: id });
	const pair = (from: string, done = false): Pair => ({
		done,
		from: place(from),
		to: place("keep"),
	});

	test("a person who saved both keeps one save, with the tags and notes of both", () => {
		const uses = usesOf({
			saves: [
				{ _id: 1, entryId: "keep", note: "a", tags: ["x"], userId: "ann" },
				{ _id: 2, entryId: "old", note: "b", tags: ["y"], userId: "ann" },
				{ _id: 3, entryId: "old", tags: [], userId: "ben" },
				{ _id: 4, entryId: "old", organizationId: "team", userId: "ann" },
				{ _id: 5, entryId: "older", tags: [], userId: "ben" },
			],
		});
		const first = planUses(uses, pair("old"));
		expect(first.same).toBe(1);
		expect(first.changes.map(({ filter, update }) => [filter, update])).toEqual(
			[
				[
					{ _id: 1, note: "a" },
					{
						$addToSet: {
							collectionIds: { $each: [] },
							tags: { $each: ["y"] },
						},
						$set: { note: "a\n\nb" },
					},
				],
				[{ _id: 3, entryId: "old" }, { $set: { entryId: "keep" } }],
				[{ _id: 4, entryId: "old" }, { $set: { entryId: "keep" } }],
			]
		);
		// Ben's save came over from the first repeat, so this one stays.
		expect(planUses(uses, pair("older"))).toEqual({ changes: [], same: 1 });
	});

	test("what a person took off after the merge does not come back", () => {
		const uses = usesOf({
			saves: [
				{ _id: 1, entryId: "keep", tags: [], userId: "ann" },
				{ _id: 2, entryId: "old", tags: ["y"], userId: "ann" },
			],
		});
		expect(planUses(uses, pair("old", true)).changes).toEqual([]);
	});

	test("likes: each person once, and nothing is left for a second run", () => {
		const uses = usesOf({
			likes: [
				{ _id: 1, itemId: "keep", likedBy: ["ann"] },
				{ _id: 2, itemId: "old", likedBy: ["ann", "ben"] },
			],
		});
		const { changes, same } = planUses(uses, pair("old"));
		expect(same).toBe(1);
		expect(changes.map(({ update }) => update)).toEqual([
			{ $addToSet: { likedBy: { $each: ["ann", "ben"] } } },
			{ $pullAll: { likedBy: ["ann", "ben"] } },
		]);
		expect(planUses(uses, pair("old"))).toEqual({ changes: [], same: 0 });
	});
});
