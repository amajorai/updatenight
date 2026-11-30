import { describe, expect, it, mock } from "bun:test";
import {
	escapeRegex,
	KEYWORD_QUERY_MAX_LENGTH,
	keywordTerms,
	normalizeKeywordQuery,
	planKeywordSearch,
	runKeywordSearch,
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
