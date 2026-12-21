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
import {
	hasMentionMarkdown,
	mentionMarkdown,
	mentionNode,
} from "./post-mention";

const p = (...children: RichNode[]): RichNode => ({ children, type: "p" });

/** The tokens as a short string, so a test reads at a glance. */
function shape(tokens: InlineToken[]): string {
	return tokens
		.map((token) => {
			if (token.kind === "text") {
				return token.text;
			}
			if (token.kind === "link") {
				return `<${token.href}|${shape(token.children)}>`;
			}
			if (token.kind === "mention") {
				return `{@${token.handle}|${token.name}}`;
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

	test("an empty draft is one empty paragraph", () => {
		expect(fromPostMarkdown("")).toEqual([
			{ children: [{ text: "" }], type: "p" },
		]);
	});
});

describe("mentions", () => {
	const withMention = p(
		{ text: "thanks " },
		mentionNode("ada", "Ada Lovelace"),
		{ text: " for this" }
	);

	test("save as a user:// link, the way Ryu keeps them", () => {
		expect(toPostMarkdown([withMention])).toBe(
			"thanks [@Ada Lovelace](user://ada) for this"
		);
	});

	test("read back as a mention token", () => {
		const [block] = parsePost("thanks [@Ada Lovelace](user://ada) for this");
		expect(block?.kind).toBe("paragraph");
		if (block?.kind === "paragraph") {
			expect(shape(block.children)).toBe("thanks {@ada|Ada Lovelace} for this");
		}
	});

	test("survive an edit: markdown to editor and back is the same", () => {
		const saved =
			"- hi [@Ada Lovelace](user://ada)\n- **bold** [@Bo](user://bo_1)";
		expect(toPostMarkdown(fromPostMarkdown(saved))).toBe(saved);
		const quote = "> ask [@Ada Lovelace](user://ada) first";
		expect(toPostMarkdown(fromPostMarkdown(quote))).toBe(quote);
	});

	test("keep names with brackets and backslashes whole", () => {
		const saved = mentionMarkdown("odd", "A]B\\C");
		expect(saved).toBe("[@A\\]B\\\\C](user://odd)");
		const [block] = parsePost(saved);
		if (block?.kind === "paragraph") {
			expect(shape(block.children)).toBe("{@odd|A]B\\C}");
		}
	});

	test("read as @Name in plain text, so tags and counts ignore the link", () => {
		expect(toPlainText([withMention])).toBe("thanks @Ada Lovelace for this");
	});

	test("typed text that looks like a mention stays text", () => {
		const typed = p({ text: "[@x](user://y)" });
		const saved = toPostMarkdown([typed]);
		expect(saved).not.toBe("[@x](user://y)");
		const [block] = parsePost(saved);
		if (block?.kind === "paragraph") {
			expect(shape(block.children)).toBe("[@x](user://y)");
		}
	});

	test("old posts with a bare @handle keep reading as text", () => {
		const [block] = parsePost("hi @ada and [site](https://a.dev)");
		if (block?.kind === "paragraph") {
			expect(shape(block.children)).toBe("hi @ada and <https://a.dev|site>");
		}
	});

	test("a pasted saved mention is found", () => {
		expect(hasMentionMarkdown("see [@Ada](user://ada)!")).toBe(true);
		expect(hasMentionMarkdown("see [Ada](https://ada.dev)")).toBe(false);
	});
});
