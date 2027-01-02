import { describe, expect, it } from "bun:test";
import {
	joinRanked,
	matchNames,
	nameKey,
	tellingWords,
	typosBetween,
} from "./agent-catalog-rank.ts";

const entry = (name: string) => ({
	id: name,
	name,
	slug: name.toLowerCase().replaceAll(" ", "-"),
});
const ENTRIES = ["Bun", "editorcn", "React Email", "Vector Atlas", "Zed"].map(
	entry
);

describe("names in a question", () => {
	it("reads a name without case, spaces, signs and accents", () => {
		expect(nameKey("Shad CN")).toBe("shadcn");
		expect(nameKey("Café.js")).toBe("cafejs");
	});

	it("finds a name that is written in another way", () => {
		for (const query of [
			"Vector Atlas",
			"vectoratlas",
			"the vector-atlas tool",
		]) {
			expect(matchNames(query, ENTRIES).exact).toEqual(["Vector Atlas"]);
		}
	});

	it("finds a name with a typo, and not a name that is another word", () => {
		expect(matchNames("vectro atlas", ENTRIES).near).toEqual(["Vector Atlas"]);
		expect(matchNames("editorn", ENTRIES).near).toEqual(["editorcn"]);
		expect(matchNames("ediblecn", ENTRIES)).toEqual({
			exact: [],
			near: [],
			part: [],
		});
		// Short names have no room for a typo.
		expect(matchNames("zod", ENTRIES).near).toEqual([]);
	});

	it("finds a name inside a longer question", () => {
		expect(matchNames("is bun faster than node", ENTRIES).part).toEqual([
			"Bun",
		]);
		expect(matchNames("react email templates guide", ENTRIES).part).toEqual([
			"React Email",
		]);
	});

	it("counts a swap of two letters as one typo", () => {
		expect(typosBetween("atlas", "altas", 2)).toBe(1);
		expect(typosBetween("atlas", "atlas", 2)).toBe(0);
		expect(typosBetween("atlas", "compass", 1)).toBe(2);
	});
});

describe("the words of a question", () => {
	it("leaves out the words that hundreds of entries hold", () => {
		expect(tellingWords("the best tool for email")).toEqual(["email"]);
		expect(tellingWords("best tools")).toEqual(["best", "tools"]);
	});
});

describe("one order from several", () => {
	it("puts what two searches agree on before what one of them found", () => {
		expect(
			joinRanked([
				{ ids: ["a", "b"], weight: 1 },
				{ ids: ["c", "b"], weight: 1 },
			])
		).toEqual(["b", "a", "c"]);
	});

	it("counts an entry once per list and follows the weights", () => {
		expect(
			joinRanked([
				{ ids: ["a", "a", "a"], weight: 1 },
				{ ids: ["b"], weight: 2 },
			])
		).toEqual(["b", "a"]);
	});
});
