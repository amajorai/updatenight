import { describe, expect, it, mock } from "bun:test";
import { fakeQuery, type QueryLog } from "@updatenight/db/testing/fake-query";
import { bestMatchPipeline, readEntryList } from "./entry-list-read.ts";

type EntryModel = Parameters<typeof readEntryList>[0];

const FILTER = { $text: { $search: "x" }, kind: "tool", status: "published" };
const PAGE = { limit: 24, skip: 48 };

interface NameMatch {
	$regexMatch: { options: string; regex: string };
}
interface NameRank {
	$cond: [NameMatch, number, NameRank | number];
}

/** The place the pipeline gives a name: 0 the name itself, 1 starts with it. */
function rankOf(q: string, name: string): number {
	const project = bestMatchPipeline({}, q, PAGE)[1] as unknown as {
		$project: { nameRank: NameRank };
	};
	let rank: NameRank | number = project.$project.nameRank;
	while (typeof rank !== "number") {
		const [{ $regexMatch }, matched, other]: NameRank["$cond"] = rank.$cond;
		const regex = new RegExp($regexMatch.regex, `${$regexMatch.options}u`);
		rank = regex.test(name) ? matched : other;
	}
	return rank;
}

describe("bestMatchPipeline", () => {
	it("puts the entry with the searched name first, in any case", () => {
		for (const [q, name] of [
			["claude code", "Claude Code"],
			["  Claude   CODE ", "claude code"],
			["next.js", "Next.js"],
			["C++", "c++"],
			["日本語", "日本語"],
		] as const) {
			expect(rankOf(q, name)).toBe(0);
		}
	});

	it("then names that start with the searched words, then all others", () => {
		expect(rankOf("claude code", "Claude Code Templates")).toBe(1);
		expect(rankOf("next.js", "Next.js: Commerce")).toBe(1);
		expect(rankOf("claude code", "Codex plugin for Claude Code")).toBe(2);
		expect(rankOf("cursor", "ipad-cursor")).toBe(2);
		// The start of a longer word is not the searched word.
		expect(rankOf("go", "Goose")).toBe(2);
		// A dot is a dot, not any character.
		expect(rankOf("next.js", "next-js")).toBe(2);
	});

	it("matches first, so the text index serves it, and pages a fixed order", () => {
		const stages = bestMatchPipeline(FILTER, "x", PAGE);
		expect(stages[0]).toEqual({ $match: FILTER });
		expect(stages.slice(2)).toEqual([
			{ $sort: { nameRank: 1, score: -1, _id: 1 } },
			{ $skip: 48 },
			{ $limit: 24 },
			{ $project: { _id: 1 } },
		]);
	});
});

describe("readEntryList", () => {
	function model(order: string[]) {
		const log: QueryLog = {};
		const rows = [{ _id: "a" }, { _id: "b" }, { _id: "c" }];
		const aggregate = mock(() => order.map((_id) => ({ _id })));
		const Entry = {
			aggregate,
			find: () => fakeQuery(() => rows, log),
		} as unknown as EntryModel;
		return { aggregate, Entry, log };
	}
	const base = { fields: "name", filter: FILTER, page: PAGE } as const;

	it("answers a search in the order of the best match", async () => {
		const { aggregate, Entry } = model(["c", "a", "gone"]);
		const rows = await readEntryList(Entry, { ...base, q: "x", sort: "best" });
		expect(rows).toEqual([{ _id: "c" }, { _id: "a" }]);
		expect(aggregate).toHaveBeenCalledTimes(1);
	});

	it("needs no aggregation for any other order, or without a search", async () => {
		const { aggregate, Entry, log } = model([]);
		await readEntryList(Entry, { ...base, q: " ", sort: "best" });
		expect(log.sort).toEqual({ publishedAt: -1 });
		await readEntryList(Entry, { ...base, q: "x", sort: "stars" });
		expect(log).toMatchObject({
			limit: 24,
			skip: 48,
			sort: { "github.stars": -1, publishedAt: -1, _id: 1 },
		});
		expect(aggregate).not.toHaveBeenCalled();
	});
});
