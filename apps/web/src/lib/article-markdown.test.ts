import { describe, expect, test } from "bun:test";
import { parseArticle } from "./article-markdown";

const text = (value: string) => ({ kind: "text" as const, text: value });

describe("parseArticle", () => {
	test("headings, in two sizes, end the paragraph before them", () => {
		expect(
			parseArticle("Intro\n## One **bold**\nText\n#### Small\n# Big")
		).toEqual([
			{ children: [text("Intro")], kind: "paragraph" },
			{
				children: [text("One "), { children: [text("bold")], kind: "bold" }],
				kind: "heading",
				level: 2,
			},
			{ children: [text("Text")], kind: "paragraph" },
			{ children: [text("Small")], kind: "heading", level: 3 },
			{ children: [text("Big")], kind: "heading", level: 2 },
		]);
		expect(parseArticle("#launch day")[0]?.kind).toBe("paragraph");
	});

	test("paragraphs, quotes and lists read as in a post", () => {
		expect(
			parseArticle("One\n\nTwo\n\n> Said\n\n- a\n- b\n\n1. c").map(
				(block) => block.kind
			)
		).toEqual(["paragraph", "paragraph", "quote", "bullets", "numbers"]);
	});

	test("a picture stands on its own, also from inside a line", () => {
		expect(
			parseArticle("Before ![A cat](https://a.test/cat.png) after")
		).toEqual([
			{ children: [text("Before ")], kind: "paragraph" },
			{ alt: "A cat", kind: "image", src: "https://a.test/cat.png" },
			{ children: [text(" after")], kind: "paragraph" },
		]);
	});

	test("only an https address is a picture", () => {
		for (const src of [
			"http://a.test/x.png",
			"javascript:alert(1)",
			"data:image/svg+xml,x",
			"https://me:pw@a.test/x.png",
		]) {
			expect(
				parseArticle(`![x](${src})`).some((block) => block.kind === "image")
			).toBe(false);
		}
	});

	test("code keeps its text, and a block left open runs to the end", () => {
		expect(parseArticle("```ts\n# not a heading\n\n**x**\n```\nAfter")).toEqual(
			[
				{ kind: "code", text: "# not a heading\n\n**x**" },
				{ children: [text("After")], kind: "paragraph" },
			]
		);
		expect(parseArticle("```\nopen")).toEqual([{ kind: "code", text: "open" }]);
	});

	test("a mention stands beside code, and its name stays plain", () => {
		expect(parseArticle("`x` by [@A `b`](user://ada)")).toEqual([
			{
				children: [
					{ kind: "code", text: "x" },
					text(" by "),
					{ handle: "ada", kind: "mention", name: "A `b`" },
				],
				kind: "paragraph",
			},
		]);
	});

	test("inline code keeps its marks", () => {
		expect(parseArticle("Use `a*b*c` **now `x`**")).toEqual([
			{
				children: [
					text("Use "),
					{ kind: "code", text: "a*b*c" },
					text(" "),
					{
						children: [text("now "), { kind: "code", text: "x" }],
						kind: "bold",
					},
				],
				kind: "paragraph",
			},
		]);
	});

	test("HTML stays the text it was typed as", () => {
		expect(parseArticle("<script>alert(1)</script>")).toEqual([
			{ children: [text("<script>alert(1)</script>")], kind: "paragraph" },
		]);
	});

	test("a script address is never a link", () => {
		expect(
			JSON.stringify(parseArticle("[x](javascript:alert(1))"))
		).not.toContain('"link"');
	});

	test("a text made to be slow is shown plain, and quickly", () => {
		const started = performance.now();
		const blocks = parseArticle("*a ".repeat(16_000));
		expect(blocks).toHaveLength(1);
		expect(performance.now() - started).toBeLessThan(1000);
	});
});
