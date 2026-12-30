import { describe, expect, test } from "bun:test";
import {
	fromPostMarkdown,
	hashtagsOf,
	type InlineToken,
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
const SAVED = "thanks [@Ada Lovelace](user://ada) for this";

/** A short readable form of a parsed line. */
function shape(tokens: InlineToken[]): string {
	return tokens
		.map((token) => {
			if (token.kind === "text") {
				return token.text;
			}
			return token.kind === "mention"
				? `{${token.handle}|${token.name}}`
				: `(${token.kind} ${shape(token.children)})`;
		})
		.join("");
}

function lineShape(markdown: string): string {
	const [block] = parsePost(markdown);
	if (block?.kind !== "paragraph") {
		throw new Error("expected one paragraph");
	}
	return shape(block.children);
}

const edited = (markdown: string) =>
	toPostMarkdown(fromPostMarkdown(markdown, { mentions: true }));

describe("writing and reading a mention", () => {
	test("is saved as a user:// link and read back", () => {
		const line = p({ text: "thanks " }, mentionNode("Ada", "Ada Lovelace"), {
			text: " for this",
		});
		expect(toPostMarkdown([line])).toBe(SAVED);
		expect(lineShape(SAVED)).toBe("thanks {ada|Ada Lovelace} for this");
		expect(toPlainText([line])).toBe("thanks @Ada Lovelace for this");
	});

	test("keeps no character in a name that could end it early", () => {
		expect(mentionMarkdown("odd", "A]B\\C[\nD")).toBe("[@A B C D](user://odd)");
		expect(mentionMarkdown("odd", " ]] ")).toBe("[@odd](user://odd)");
		const long = mentionMarkdown("odd", "x".repeat(500));
		expect(lineShape(long)).toBe(`{odd|${"x".repeat(80)}}`);
	});

	test("is plain words when the handle is not a handle", () => {
		expect(mentionMarkdown("a) [x](https://evil.test", "Ada")).toBe("@Ada");
		expect(mentionMarkdown("", "Ada")).toBe("@Ada");
	});

	test("a mark in a name or a handle does not end the style around it", () => {
		expect(lineShape("_hi [@A_ b](user://bo_) you_")).toBe(
			"(italic hi {bo_|A_ b} you)"
		);
		expect(lineShape("**hi [@A** b](user://bo) you**")).toBe(
			"(bold hi {bo|A** b} you)"
		);
	});

	test("does not hide a link to another place", () => {
		expect(lineShape("[@Ada](https://evil.test)")).toBe("(link @Ada)");
		expect(lineShape("[@Ada](javascript://ada)")).toBe(
			"[@Ada](javascript://ada)"
		);
	});
});

describe("mentions that are saved already", () => {
	test("read with a bracket and a backslash escaped in the name", () => {
		expect(lineShape("[@A\\]B\\\\C](user://odd)")).toBe("{odd|A]B\\C}");
	});

	test("a bare @handle keeps reading as text", () => {
		expect(lineShape("hi @ada, and me@ada.test")).toBe(
			"hi @ada, and me@ada.test"
		);
		expect(hasMentionMarkdown("hi @ada")).toBe(false);
	});

	test("survive an edit in lines, lists, quotes and styled words", () => {
		for (const saved of [
			SAVED,
			"[@Ada](user://ada)",
			"[@Ada](user://ada)[@Bo](user://bo_1)",
			"- hi [@Ada](user://ada)\n- **bold** [@Bo](user://bo_1)",
			"> ask [@Ada](user://ada) first",
			"1. [@Ada](user://ada)\n2. two",
		]) {
			expect(edited(saved)).toBe(saved);
			// Also in an editor that does not know mentions.
			expect(toPostMarkdown(fromPostMarkdown(saved))).toBe(saved);
		}
	});

	test("have a text on both sides in the editor", () => {
		const [line] = fromPostMarkdown("[@Ada](user://ada)[@Bo](user://bo_1)", {
			mentions: true,
		}) as { children: RichNode[] }[];
		expect(line?.children.map((node) => "text" in node)).toEqual([
			true,
			false,
			true,
			false,
			true,
		]);
	});

	test("count and tag as the words people see", () => {
		const words = toPlainText(fromPostMarkdown(`${SAVED} #launch`));
		expect(words).toBe("thanks @Ada Lovelace for this #launch");
		expect(hashtagsOf(words)).toEqual(["launch"]);
	});

	test("are found in pasted text", () => {
		expect(hasMentionMarkdown("see [@Ada](user://ada)!")).toBe(true);
		expect(hasMentionMarkdown("see [Ada](https://ada.test)")).toBe(false);
	});
});

describe("words around mentions", () => {
	test("keep the escapes they need", () => {
		for (const text of [
			"a *star* and [a link](https://a.test)",
			"back\\[slash",
			"[[a](b",
			"  spaces  [ ] [x] (y)  ",
			"[a\nb](c)",
			"\\[@Ada](user://ada)",
		]) {
			const saved = toPostMarkdown([p({ text: `x${text}x` })]);
			expect(toPlainText(fromPostMarkdown(saved))).toBe(
				toPlainText([p({ text: `x${text}x` })])
			);
		}
	});

	test("move spaces at the edges of a style outside of it", () => {
		const line = p(
			{ text: "a" },
			{ bold: true, text: "  b c  " },
			{ text: "d" }
		);
		expect(toPostMarkdown([line])).toBe("a  **b c**  d");
		expect(toPostMarkdown([p({ text: "a" }, { bold: true, text: "  " })])).toBe(
			"a"
		);
	});
});

describe("hostile and very long text ends quickly", () => {
	const LENGTH = 100_000;
	const fill = (piece: string) =>
		piece.repeat(Math.ceil(LENGTH / piece.length));
	// Far more than either takes, and far less than a freeze.
	const LIMIT_MS = 1000;

	const HOSTILE = [
		"[@",
		"[@a",
		"[@Ada](user://",
		"[@Ada](user://ada) ",
		"[@\\",
		"[",
		"](",
		"@",
		"\\",
		`x${" ".repeat(LENGTH)}`,
	];

	test("writing what is in the editor, as every key does", () => {
		for (const piece of HOSTILE) {
			const nodes = [p({ text: `${fill(piece)}x` })];
			const start = performance.now();
			toPostMarkdown(nodes);
			toPlainText(nodes);
			expect(performance.now() - start).toBeLessThan(LIMIT_MS);
		}
	});

	test("looking for a mention in pasted text", () => {
		for (const piece of HOSTILE) {
			const text = fill(piece);
			const start = performance.now();
			hasMentionMarkdown(text);
			expect(performance.now() - start).toBeLessThan(LIMIT_MS);
		}
	});

	test("reading a post of the greatest length", () => {
		for (const piece of [...HOSTILE, "*a ", "_a ", "~~a ", "**[@a"]) {
			const post = fill(piece).slice(0, 2000);
			const start = performance.now();
			fromPostMarkdown(post, { mentions: true });
			expect(performance.now() - start).toBeLessThan(LIMIT_MS);
		}
	});
});
