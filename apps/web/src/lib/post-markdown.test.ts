import { describe, expect, test } from "bun:test";
import {
	fromPostMarkdown,
	hashtagsOf,
	type InlineToken,
	parseInline,
	parsePost,
	type RichNode,
	toPlainText,
	toPostMarkdown,
} from "./post-markdown";

const p = (...children: RichNode[]): RichNode => ({ children, type: "p" });

/** The tokens as a short string, so a test reads at a glance. */
function shape(tokens: InlineToken[]): string {
	return tokens
		.map((token) => {
			if (token.kind === "text" || token.kind === "code") {
				return token.text;
			}
			if (token.kind === "link") {
				return `<${token.href}|${shape(token.children)}>`;
			}
			return `(${token.kind} ${shape(token.children)})`;
		})
		.join("");
}

/** What the post card shows for what the editor holds. */
const roundTrip = (...nodes: RichNode[]) =>
	parsePost(toPostMarkdown(nodes)).map((block) =>
		"children" in block
			? `${block.kind}: ${shape(block.children)}`
			: `${block.kind}: ${block.items.map(shape).join(" | ")}`
	);

describe("toPostMarkdown", () => {
	test("writes paragraphs, marks, quotes and lists", () => {
		const markdown = toPostMarkdown([
			p(
				{ text: "Shipped " },
				{ bold: true, text: "search" },
				{ text: " and " },
				{ italic: true, text: "saved lists" },
				{ text: " today." }
			),
			{ children: [{ text: "Small steps." }], type: "blockquote" },
			{
				children: [
					{
						children: [{ children: [{ text: "one" }], type: "lic" }],
						type: "li",
					},
					{
						children: [{ children: [{ text: "two" }], type: "lic" }],
						type: "li",
					},
				],
				type: "ol",
			},
		]);
		expect(markdown).toBe(
			"Shipped **search** and _saved lists_ today.\n\n> Small steps.\n\n1. one\n2. two"
		);
	});

	test("drops empty paragraphs and trims the ends", () => {
		expect(toPostMarkdown([p({ text: "" }), p({ text: " hi " })])).toBe("hi");
		expect(toPostMarkdown([p({ text: "" })])).toBe("");
	});

	test("keeps web addresses and snake_case words as typed", () => {
		expect(
			toPostMarkdown([p({ text: "see https://a.dev/x_y_z and my_var" })])
		).toBe("see https://a.dev/x_y_z and my_var");
	});
});

describe("the editor and the post card agree", () => {
	test("typed symbols stay symbols", () => {
		expect(roundTrip(p({ text: "2 * 3 * 4 and _why_ and ~~no~~" }))).toEqual([
			"paragraph: 2 * 3 * 4 and _why_ and ~~no~~",
		]);
		expect(roundTrip(p({ text: "- not a list" }))).toEqual([
			"paragraph: - not a list",
		]);
		expect(roundTrip(p({ text: "1. not a list" }))).toEqual([
			"paragraph: 1. not a list",
		]);
		expect(roundTrip(p({ text: "> not a quote" }))).toEqual([
			"paragraph: > not a quote",
		]);
		expect(roundTrip(p({ text: "[x](https://a.dev) stays text" }))).toEqual([
			"paragraph: [x](<https://a.dev|https://a.dev>) stays text",
		]);
	});

	test("marks survive, also together and next to each other", () => {
		expect(
			roundTrip(
				p(
					{ bold: true, italic: true, text: "both" },
					{ text: " " },
					{ bold: true, text: "a" },
					{ italic: true, text: "b" },
					{ strikethrough: true, text: " gone " }
				)
			)
		).toEqual([
			"paragraph: (bold (italic both)) (bold a)(italic b) (strike gone)",
		]);
	});

	test("a styled run with a space at its edge still styles", () => {
		expect(roundTrip(p({ bold: true, text: "bold " }, { text: "x" }))).toEqual([
			"paragraph: (bold bold) x",
		]);
	});

	test("lists and quotes come back as lists and quotes", () => {
		expect(
			roundTrip(
				{
					children: [
						{
							children: [
								{ children: [{ bold: true, text: "a" }], type: "lic" },
							],
							type: "li",
						},
						{
							children: [{ children: [{ text: "b" }], type: "lic" }],
							type: "li",
						},
					],
					type: "ul",
				},
				{ children: [{ text: "said" }], type: "blockquote" }
			)
		).toEqual(["bullets: (bold a) | b", "quote: said"]);
	});
});

describe("parsePost", () => {
	test("keeps the line breaks of a plain old post", () => {
		expect(parsePost("line one\nline two\n\nnext")).toEqual([
			{
				children: [{ kind: "text", text: "line one\nline two" }],
				kind: "paragraph",
			},
			{ children: [{ kind: "text", text: "next" }], kind: "paragraph" },
		]);
	});

	test("links web addresses without the full stop after them", () => {
		expect(shape(parseInline("Try https://a.dev/x?y=1. Now"))).toBe(
			"Try <https://a.dev/x?y=1|https://a.dev/x?y=1>. Now"
		);
	});

	test("never makes a link out of a script address", () => {
		expect(shape(parseInline("[x](javascript:alert(1))"))).toBe(
			"[x](javascript:alert(1))"
		);
	});

	test("leaves a lone star or underscore alone", () => {
		expect(shape(parseInline("5 * 3 and a_b and *open"))).toBe(
			"5 * 3 and a_b and *open"
		);
	});
});

describe("hashtagsOf", () => {
	test("finds each tag once, in lower case", () => {
		expect(
			hashtagsOf("Shipped #Launch today #build_in_public #launch")
		).toEqual(["launch", "build_in_public"]);
	});

	test("ignores a hash inside a word or an address", () => {
		expect(hashtagsOf("a#b https://a.dev/#top")).toEqual([]);
	});

	test("makes no tag of one that is too long, and never cuts it", () => {
		const longest = "a".repeat(32);
		expect(hashtagsOf(`#${longest} #${longest}b #launch`)).toEqual([
			longest,
			"launch",
		]);
		// The API counts each of these bold letters as two.
		expect(hashtagsOf(`#${"𝗮".repeat(16)}`)).toHaveLength(1);
		expect(hashtagsOf(`#${"𝗮".repeat(17)} #launch`)).toEqual(["launch"]);
	});
});

describe("toPlainText", () => {
	test("joins blocks with new lines", () => {
		expect(
			toPlainText([p({ text: "a" }, { text: "b" }), p({ text: "c" })])
		).toBe("ab\nc");
	});
});

describe("fromPostMarkdown", () => {
	test("gives back the Markdown it was made from", () => {
		const samples = [
			"Shipped **v2** today, _finally_.",
			"> a quote\n\nthen words",
			"- one\n- **two**\n\n1. first\n2. second",
			"Line one\nline two ~~gone~~ https://example.com/a",
		];
		for (const markdown of samples) {
			expect(toPostMarkdown(fromPostMarkdown(markdown))).toBe(markdown);
		}
	});

	test("a link with words of its own keeps its address", () => {
		const samples = [
			"See [our docs](https://a.dev/docs) first.",
			"[our docs](https://a.dev/docs)",
			"**[our docs](https://a.dev/docs)** and _[more](https://b.dev)_",
			"**Read [our docs](https://a.dev/x_y) now** ~~[old](https://b.dev)~~",
			"*see [our docs](https://a.dev/_x_/) now*",
			"- [one](https://a.dev)\n- two [three](https://b.dev)\n\n> [four](https://c.dev)",
			"[*big* news_](https://a.dev/a*b) and [](https://b.dev)",
			"a_b \\*c\\* [x](https://a.dev/?q=[1]&r=2) \\[y](https://b.dev)",
			"[a](https://a.dev)[b](https://b.dev), then https://c.dev",
			"[@Ada](https://a.dev/@ada) asked [@Ada](user://ada)",
		];
		for (const markdown of samples) {
			expect(toPostMarkdown(fromPostMarkdown(markdown))).toBe(markdown);
			expect(
				toPostMarkdown(fromPostMarkdown(markdown, { mentions: true }))
			).toBe(markdown);
		}
	});

	test("a link stays a link when the words around it change", () => {
		const [line] = fromPostMarkdown("See [our docs](https://a.dev/x_y).") as {
			children: RichNode[];
		}[];
		const edited = p(
			{ text: "Do *not* skip [this " },
			...(line?.children ?? []).slice(1),
			{ text: " [x](https://b.dev)" }
		);
		expect(roundTrip(edited)).toEqual([
			"paragraph: Do *not* skip [this <https://a.dev/x_y|our docs>. [x](<https://b.dev|https://b.dev>)",
		]);
	});

	test("counts and tags see the words of a link, not its address", () => {
		const words = toPlainText(
			fromPostMarkdown("Read [the \\*docs\\*](https://a.dev/#top) #launch")
		);
		expect(words).toBe("Read the *docs* #launch");
		expect(hashtagsOf(words)).toEqual(["launch"]);
	});

	test("an empty draft is one empty paragraph", () => {
		expect(fromPostMarkdown("")).toEqual([
			{ children: [{ text: "" }], type: "p" },
		]);
	});
});
