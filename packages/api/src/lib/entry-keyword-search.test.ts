import { expect, it } from "bun:test";
import { fakeQuery } from "@updatenight/db/testing/fake-query";
import { searchEntriesByKeyword } from "./entry-keyword-search.ts";

type EntryModel = Parameters<typeof searchEntriesByKeyword>[0];
interface Row {
	_id: string;
	name: string;
}

const LOOKUP = {
	fields: { name: 1 },
	filter: { status: "published" },
} as const;

/** Rows in the order of their text score; a name filter keeps its matches. */
function model(rows: Row[], textFails = false) {
	return {
		find: (filter: { $text?: unknown; name?: RegExp }) =>
			fakeQuery(({ limit }) => {
				if (filter.$text && textFails) {
					return Promise.reject(new Error("text index is being built"));
				}
				const { name } = filter;
				return rows
					.filter((row) => !(name instanceof RegExp) || name.test(row.name))
					.slice(0, limit);
			}),
	} as unknown as EntryModel;
}

const ROWS = [
	{ _id: "1", name: "Codex plugin for Claude Code" },
	{ _id: "2", name: "Claude Code Game Studios" },
	{ _id: "3", name: "Claude Code" },
];

it("puts the entry with the searched name first, once, inside the limit", async () => {
	const search = async (limit: number) =>
		(
			await searchEntriesByKeyword<Row>(model(ROWS), "claude code", {
				...LOOKUP,
				limit,
			})
		).map((row) => row._id);
	expect(await search(3)).toEqual(["3", "1", "2"]);
	// It is there even when its score alone would have left it out.
	expect(await search(2)).toEqual(["3", "1"]);
});

it("reports a failing text index once and answers by name", async () => {
	const failures: unknown[] = [];
	const rows = await searchEntriesByKeyword<Row>(
		model(ROWS, true),
		"claude code",
		{ ...LOOKUP, limit: 5 },
		(error) => failures.push(error)
	);
	expect(rows).toHaveLength(3);
	expect(failures).toHaveLength(1);
});

it("finds nothing for a query without a word", async () => {
	expect(
		await searchEntriesByKeyword<Row>(model(ROWS), "?!", {
			...LOOKUP,
			limit: 5,
		})
	).toEqual([]);
});
