import { describe, expect, it } from "bun:test";
import { rankTargets, standingOf, takeTurns } from "./follow-suggestions.ts";

describe("rankTargets", () => {
	it("puts the most followed first, then the most active", () => {
		const standing = standingOf(
			[
				{ _id: "loved", count: 5 },
				{ _id: "liked", count: 2 },
			],
			[
				{ _id: "quiet", count: 1 },
				{ _id: "busy", count: 4 },
				{ _id: "liked", count: 1 },
			]
		);
		expect(rankTargets(standing, new Set())).toEqual([
			"loved",
			"liked",
			"busy",
			"quiet",
		]);
	});

	it("leaves out who is followed already", () => {
		const standing = standingOf(
			[{ _id: "a", count: 3 }],
			[{ _id: "b", count: 1 }]
		);
		expect(rankTargets(standing, new Set(["a"]))).toEqual(["b"]);
	});

	it("adds up the entries and the news of one publisher", () => {
		const standing = standingOf(
			[],
			[
				{ _id: "both", count: 2 },
				{ _id: "one", count: 3 },
				{ _id: "both", count: 2 },
			]
		);
		expect(rankTargets(standing, new Set())).toEqual(["both", "one"]);
	});
});

describe("takeTurns", () => {
	it("mixes the lists and fills up from the longer one", () => {
		expect(takeTurns([["p1"], ["b1", "b2", "b3"]], 6)).toEqual([
			"p1",
			"b1",
			"b2",
			"b3",
		]);
		expect(
			takeTurns(
				[
					["p1", "p2"],
					["b1", "b2"],
				],
				3
			)
		).toEqual(["p1", "b1", "p2"]);
	});

	it("gives a third list its turn", () => {
		expect(takeTurns([["p1", "p2"], ["b1"], ["t1", "t2"]], 4)).toEqual([
			"p1",
			"b1",
			"t1",
			"p2",
		]);
	});

	it("is empty with nothing to suggest", () => {
		expect(takeTurns([[], []], 6)).toEqual([]);
	});
});
