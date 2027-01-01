import { describe, expect, it } from "bun:test";
import { articleExcerpt, readingMinutes } from "./article-text.ts";

const WHOLE_LAST_WORD = /(lovely|words)…$/;

describe("the first words of an article", () => {
	it("reads as plain text, without styling, headings, code and images", () => {
		const markdown = [
			"# How it started",
			"",
			"![The first page](https://files.example.test/a.png)",
			"We shipped **one** thing with [a tool](https://example.test/x) in `main`.",
			"",
			"```ts",
			"const secret = 1;",
			"```",
			"> Keep it _small_.",
			"- Then snake_case won",
		].join("\n");
		expect(articleExcerpt(markdown)).toBe(
			"We shipped one thing with a tool in main. Keep it small. Then snake_case won"
		);
	});

	it("uses the headings when there is nothing else", () => {
		expect(articleExcerpt("## Only a heading")).toBe("Only a heading");
		expect(articleExcerpt("```\ncode\n```")).toBe("");
	});

	it("cuts a long text at a word", () => {
		const excerpt = articleExcerpt("lovely words ".repeat(60));
		expect(excerpt.length).toBeLessThanOrEqual(281);
		expect(excerpt).toMatch(WHOLE_LAST_WORD);
	});

	it("shows typed marks without the backslash they are saved with", () => {
		expect(articleExcerpt("5 \\* 3 is \\_not\\_ **8**")).toBe(
			"5 * 3 is _not_ 8"
		);
	});

	it("keeps a mark that stands alone between spaces", () => {
		expect(articleExcerpt("Price 5 * 3 and 2 * 4, *not* _more_.")).toBe(
			"Price 5 * 3 and 2 * 4, not more."
		);
	});

	it("keeps the start of a text without spaces, and whole emoji", () => {
		const chinese = `开始。\n\n${"我们今天发布了新版本。".repeat(60)}`;
		expect(articleExcerpt(chinese)).toHaveLength(281);
		const rockets = articleExcerpt(`a${"🚀".repeat(200)}`);
		expect(rockets).toBe(`a${"🚀".repeat(139)}…`);
	});
});

describe("the reading time", () => {
	it("is at least one minute, and grows with the text", () => {
		expect(readingMinutes("Short")).toBe(1);
		expect(readingMinutes("word ".repeat(1100))).toBe(5);
	});

	it("counts the letters of a language without spaces", () => {
		expect(readingMinutes("我们今天发布了新版本。".repeat(200))).toBe(4);
	});
});
