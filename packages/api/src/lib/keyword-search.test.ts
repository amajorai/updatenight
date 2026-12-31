import { describe, expect, it, mock } from "bun:test";
import {
	anyFieldContains,
	escapeRegex,
	KEYWORD_QUERY_MAX_LENGTH,
	keywordTerms,
	normalizeKeywordQuery,
	planKeywordSearch,
	runKeywordSearch,
	sameText,
	TEXT_SCORE,
} from "./keyword-search.ts";

const NAMES = [
	"React Table",
	"(beta) Charts",
	".*",
	"C++ Insights",
	"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab",
];

// What MongoDB does with the pattern: a match without case.
function namesMatching(prefixPattern: string): string[] {
	const pattern = new RegExp(prefixPattern, "i");
	return NAMES.filter((name) => pattern.test(name));
}

function lookups(byTextRows: string[] = [], byPrefixRows: string[] = []) {
	return {
		byPrefix: mock((_pattern: string) => Promise.resolve(byPrefixRows)),
		byText: mock((_search: string) => Promise.resolve(byTextRows)),
	};
}

describe("normalizing a keyword query", () => {
	it("trims and folds white space", () => {
		expect(normalizeKeywordQuery("  react \t\n table  ")).toBe("react table");
	});

	it("cuts the query at 200 characters", () => {
		const long = `${"word ".repeat(100)}tail`;
		const query = normalizeKeywordQuery(long);

		expect(KEYWORD_QUERY_MAX_LENGTH).toBe(200);
		expect(Array.from(query).length).toBeLessThanOrEqual(200);
		expect(query.startsWith("word word")).toBe(true);
		expect(query.endsWith(" ")).toBe(false);
	});

	it("does not cut a character in half", () => {
		const query = normalizeKeywordQuery("😀".repeat(250));

		expect(query).toBe("😀".repeat(200));
	});

	it("takes out control characters, which a database pattern cannot hold", () => {
		expect(normalizeKeywordQuery("re\u0000act\u0007 table\u007f")).toBe(
			"re act table"
		);
	});

	it("joins a letter with its separate accent mark", () => {
		expect(normalizeKeywordQuery("cafe\u0301")).toBe("caf\u00e9");
		// A Vietnamese keyboard: a joined letter and a separate tone mark.
		expect(normalizeKeywordQuery("vi\u00ea\u0323t")).toBe("vi\u1ec7t");
	});

	it("counts a letter and its accent as one character when it cuts", () => {
		expect(normalizeKeywordQuery("e\u0301".repeat(250))).toBe(
			"\u00e9".repeat(200)
		);
	});

	it("does not cut a letter from a mark that stays separate", () => {
		// The 200th character is the letter, the 201st its vowel sign.
		const start = "a".repeat(199);
		const fits = `${"a".repeat(198)}\u0939\u093f`;

		expect(normalizeKeywordQuery(`${start}\u0939\u093f`)).toBe(start);
		expect(normalizeKeywordQuery(`${fits} more`)).toBe(fits);
	});
});

describe("the words of a keyword query", () => {
	it("keeps the words that can match, in lower case, each once", () => {
		expect(keywordTerms("React TABLE react")).toEqual(["react", "table"]);
	});

	it("drops stop words", () => {
		expect(keywordTerms("the best database for you")).toEqual([
			"best",
			"database",
		]);
		expect(keywordTerms("what's this, isn't it")).toEqual([]);
	});

	it("drops symbols and keeps what is between them", () => {
		expect(keywordTerms("@tanstack/react-query (v5)")).toEqual([
			"tanstack",
			"react",
			"query",
			"v5",
		]);
		expect(keywordTerms("'quoted'")).toEqual(["quoted"]);
	});

	it("keeps words of other scripts", () => {
		expect(keywordTerms("数据库 búsqueda")).toEqual(["数据库", "búsqueda"]);
	});

	it("keeps a word with separate accent marks whole", () => {
		expect(keywordTerms("Cafe\u0301 caf\u00e9")).toEqual(["caf\u00e9"]);
		// No joined character exists for this letter and accent.
		expect(keywordTerms("x\u0302y table")).toEqual(["x\u0302y", "table"]);
	});

	it("keeps Hindi and Thai words whole", () => {
		const hindi = "\u0939\u093f\u0928\u094d\u0926\u0940";
		const thai = "\u0e17\u0e35\u0e48\u0e19\u0e35\u0e48";

		expect(keywordTerms(`${hindi}, ${thai}!`)).toEqual([hindi, thai]);
	});

	it("keeps a zero width joiner inside a word, not around it", () => {
		const hindi = "\u0915\u094d\u200d\u0937";
		const persian = "\u0645\u06cc\u200c\u0631\u0648\u0645";

		expect(keywordTerms(hindi)).toEqual([hindi]);
		expect(keywordTerms(persian)).toEqual([persian]);
		expect(keywordTerms("\u200dreact\u200d the\u200c")).toEqual(["react"]);
	});

	it("takes a mark or a joiner without a letter for no word", () => {
		expect(
			keywordTerms("\u0301 \u200d '\u0301' \u2764\ufe0f -\u0301react")
		).toEqual(["react"]);
	});
});

describe("planning a keyword search", () => {
	it("returns nothing to search for an empty, stop word or symbol query", () => {
		for (const query of [
			"",
			"   ",
			"the",
			"The And Of",
			"to be or not to be",
			".*",
			"(",
			"-",
			'"',
			"$%^&*()[]{}|\\",
			"\u0301",
			"\u200d",
			"'''",
		]) {
			expect(planKeywordSearch(query)).toBeNull();
		}
	});

	it("searches the text index for the words only", () => {
		expect(planKeywordSearch('  -react "table"  ')).toEqual({
			prefixPattern: '^-react "table"',
			query: '-react "table"',
			textSearch: "react table",
		});
	});

	it("gives the text score constant of MongoDB", () => {
		expect(TEXT_SCORE).toEqual({ $meta: "textScore" });
	});
});

describe("the name match", () => {
	it("escapes every character with a meaning in a pattern", () => {
		const special = [".*+?^$", "{}()|[]\\"].join("");

		expect(escapeRegex(special)).toBe(
			["\\.\\*\\+\\?\\^\\$", "\\{\\}\\(\\)\\|\\[\\]\\\\"].join("")
		);
		expect(escapeRegex("plain text 123")).toBe("plain text 123");
	});

	it("matches a query with pattern characters literally", () => {
		// `.*` as a pattern would match every name. Escaped it matches only
		// the name that starts with these two characters.
		expect(namesMatching(`^${escapeRegex(".*")}`)).toEqual([".*"]);
		expect(namesMatching(`^${escapeRegex("(")}`)).toEqual(["(beta) Charts"]);
		expect(namesMatching(`^${escapeRegex("c++")}`)).toEqual(["C++ Insights"]);
		expect(
			namesMatching(planKeywordSearch("react.*")?.prefixPattern ?? "")
		).toEqual([]);
		expect(
			namesMatching(planKeywordSearch("react t")?.prefixPattern ?? "")
		).toEqual(["React Table"]);
	});

	it("finds a name however its accents are written", () => {
		const spellings = [
			// Vietnamese: joined, apart, and joined with one of the two marks.
			["Vi\u1ec7t", "Vie\u0323\u0302t", "Vi\u00ea\u0323t", "Vi\u1eb9\u0302t"],
			["Caf\u00e9 (beta)", "Cafe\u0301 (beta)"],
			// Hindi: NFC itself keeps this letter and its dot apart.
			["\u095c\u0940", "\u0921\u093c\u0940"],
			// Korean, joined and as macOS writes it in file names.
			["\ud55c\uae00", "\u1112\u1161\u11ab\u1100\u1173\u11af"],
		];

		for (const names of spellings) {
			for (const typed of names) {
				const plan = planKeywordSearch(typed.toLowerCase());
				const byPrefix = new RegExp(plan?.prefixPattern ?? "(", "i");
				const [clause] = anyFieldContains(typed, ["name"]);
				for (const stored of names) {
					expect(byPrefix.test(stored)).toBe(true);
					expect(sameText(typed).test(stored)).toBe(true);
					expect(clause?.name?.test(`The ${stored}`)).toBe(true);
				}
			}
		}
	});

	it("does not find a name with another accent or without one", () => {
		const pattern = sameText("caf\u00e9");

		for (const name of ["cafe", "caf\u00e8", "cafe\u0300", "caf"]) {
			expect(pattern.test(name)).toBe(false);
		}
	});

	it("escapes pattern characters next to an accented letter", () => {
		const pattern = sameText("e\u0301.*|(");

		expect(pattern.test("\u00e9.*|(")).toBe(true);
		expect(pattern.test("e\u0301.*|(")).toBe(true);
		expect(pattern.test("\u00e9abc(")).toBe(false);
	});

	it("does not throw on a query that is no valid pattern", () => {
		// "db", not "a": a stop word alone gives no plan at all.
		for (const query of ["db(", "db[", "db{2", "db\\", "db)", "db|*", "db+?"]) {
			const plan = planKeywordSearch(query);

			expect(plan).not.toBeNull();
			expect(() => new RegExp(plan?.prefixPattern ?? "(", "i")).not.toThrow();
		}
	});

	it("gives no plan, so no pattern, for a stop word followed by a symbol", () => {
		for (const query of ["a(", "a[", "the.*", "of\\"]) {
			expect(planKeywordSearch(query)).toBeNull();
		}
	});

	it("cannot be made slow by a nested repeat", () => {
		// Unescaped, this pattern needs billions of steps on the long name.
		const plan = planKeywordSearch("x(a+)+$");
		const hostile = planKeywordSearch("(a+)+$ b");

		expect(plan?.prefixPattern).toBe("^x\\(a\\+\\)\\+\\$");
		const started = performance.now();
		expect(namesMatching(hostile?.prefixPattern ?? "")).toEqual([]);
		expect(namesMatching(plan?.prefixPattern ?? "")).toEqual([]);
		expect(performance.now() - started).toBeLessThan(1000);
	});
});

describe("running a keyword search", () => {
	it("answers from the text index and skips the name match", async () => {
		const source = lookups(["by text"], ["by name"]);

		const result = await runKeywordSearch("React  Table", source);

		expect(result).toEqual({ items: ["by text"], matched: "text" });
		expect(source.byText).toHaveBeenCalledWith("react table");
		expect(source.byPrefix).not.toHaveBeenCalled();
	});

	it("falls back to the name match when the text index finds nothing", async () => {
		const source = lookups([], ["by name"]);

		const result = await runKeywordSearch("supab", source);

		expect(result).toEqual({ items: ["by name"], matched: "prefix" });
		expect(source.byPrefix).toHaveBeenCalledWith("^supab");
	});

	it("passes the name match an escaped pattern", async () => {
		const source = lookups();

		const result = await runKeywordSearch("node.js (", source);

		expect(result).toEqual({ items: [], matched: "none" });
		expect(source.byText).toHaveBeenCalledWith("node js");
		expect(source.byPrefix).toHaveBeenCalledWith("^node\\.js \\(");
	});

	it("returns an empty list without any lookup for stop words and symbols", async () => {
		const source = lookups(["by text"], ["by name"]);

		for (const query of ["the and of", ".*", "(", "   "]) {
			expect(await runKeywordSearch(query, source)).toEqual({
				items: [],
				matched: "none",
			});
		}
		expect(source.byText).not.toHaveBeenCalled();
		expect(source.byPrefix).not.toHaveBeenCalled();
	});

	it("answers by name and reports it when the text lookup fails", async () => {
		const failure = new Error("text index required for $text query");
		const source = lookups([], ["by name"]);
		source.byText.mockImplementationOnce(() => Promise.reject(failure));
		const onTextFailure = mock((_error: unknown) => undefined);

		const result = await runKeywordSearch("table", source, onTextFailure);

		expect(result).toEqual({ items: ["by name"], matched: "prefix" });
		expect(onTextFailure).toHaveBeenCalledWith(failure);
	});

	it("passes on a failure of the name match", async () => {
		const source = lookups();
		source.byPrefix.mockImplementationOnce(() =>
			Promise.reject(new Error("database is down"))
		);

		await expect(runKeywordSearch("table", source)).rejects.toThrow(
			"database is down"
		);
	});
});
