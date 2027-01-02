import { describe, expect, it } from "bun:test";
import { linkNames, namedLinks } from "./agent-links.ts";
import { keptPieces } from "./agent-links-kept.ts";

// The one pattern these pieces were read with before. It is slow on long
// texts, so it only runs here, on short ones, to prove the results are equal.
const BEFORE =
	/(?:^|\n)[ \t]*(```|~~~)[\s\S]*?(?:\n[ \t]*\1|$)|(`+)(?!`)[\s\S]*?\2|!?\[(?:[^[\]\n]|\[[^\]\n]*\])*\](?:\([^)\n]*(?:\)|$)|\[[^\]\n]*\])|\[[^\]\n]*$|<[^>\n]+>|\b(?:https?:\/\/|www\.)\S+/g;

const piecesBefore = (text: string) =>
	[...text.matchAll(BEFORE)].map((match) => [
		match.index,
		match.index + match[0].length,
	]);

const SIGNS = [
	"`",
	"``",
	"```",
	"~~~",
	"[",
	"]",
	"(",
	")",
	"!",
	"<",
	">",
	"\n",
	" ",
	"\t",
	"a",
	"b_",
	"http://",
	"https://x",
	"www.",
	"\\",
];
const MIXED_TEXTS = 6000;
const MOST_SIGNS = 14;
const SEED = 7;
const STEP = 48_271;
const ROUND = 2_147_483_647;

/** The same mixed texts on every run. */
function mixedTexts(signs: string[], count: number): string[] {
	let seed = SEED;
	const below = (limit: number) => {
		seed = (seed * STEP) % ROUND;
		return seed % limit;
	};
	return Array.from({ length: count }, () =>
		Array.from(
			{ length: 1 + below(MOST_SIGNS) },
			() => signs[below(signs.length)] ?? ""
		).join("")
	);
}

const LONG = 100_000;
const AT_ONCE_MS = 2000;
const ALL_MS = 30_000;

function atOnce(run: () => unknown) {
	const start = performance.now();
	run();
	expect(performance.now() - start).toBeLessThan(AT_ONCE_MS);
}

describe("the pieces of an answer that stay as they are", () => {
	it("finds code, links, pictures, HTML and addresses", () => {
		const text =
			"a `b` ![c](/d.png) [e][f] <br> www.g.test h\n```\ni\n``` [j](/k";
		expect(keptPieces(text).map(([from, to]) => text.slice(from, to))).toEqual([
			"`b`",
			"![c](/d.png)",
			"[e][f]",
			"<br>",
			"www.g.test",
			"\n```\ni\n```",
			"[j](/k",
		]);
	});

	it("finds the same pieces as before in written answers", () => {
		for (const text of [
			"",
			"plain words",
			"```sh\nnpx gridcn add\n```",
			"  ~~~\ncode\n  ~~~ after",
			"```\nno end",
			"````\nfour\n```` tail",
			"``a`b",
			"`` a ` b `` and ```c",
			"`a``b",
			"[a [b] c](/x) and [a [b c](/x)",
			"[[a](x)\n[b]",
			"![alt](/p.png) !![x](y) ![",
			"[a](/x\n) [b](/y",
			"[a][b] [a][b\n]",
			"[]() [](",
			"<a href='x'> < > <> <<b> <c\nd>",
			"see https://x.test/a`b and www.y.test. Not xhttp://z or ahttps://q",
			"See [gridcn",
			"See [the docs of gridcn](https://x.te",
		]) {
			expect(keptPieces(text)).toEqual(piecesBefore(text));
		}
	});

	it("finds the same pieces as before in mixed signs", () => {
		for (const text of mixedTexts(SIGNS, MIXED_TEXTS)) {
			expect([text, keptPieces(text)]).toEqual([text, piecesBefore(text)]);
		}
	});

	it(
		"reads a long text of one repeated sign at once",
		() => {
			const rows = Array.from({ length: 400 }, (_, row) => "`".repeat(row + 1));
			for (const text of [
				"`".repeat(LONG),
				"[".repeat(LONG),
				"![".repeat(LONG),
				"<".repeat(LONG),
				"[a](".repeat(LONG),
				"[a][".repeat(LONG),
				"[[".repeat(LONG).concat("]"),
				"` ".repeat(LONG),
				"\n ".repeat(LONG),
				"\n```".repeat(LONG),
				"http://".repeat(LONG),
				`${rows.reverse().join(" a ")}${" ` a".repeat(LONG)}`,
			]) {
				atOnce(() => keptPieces(text));
			}
		},
		ALL_MS
	);

	it(
		"links the names of a long text of one repeated sign at once",
		() => {
			const found = namedLinks({ name: "gridcn", path: "/libraries/gridcn" });
			for (const sign of ["`", "[", "<", "[a](", "*", "[*"]) {
				const text = `gridcn ${sign.repeat(LONG)}`;
				atOnce(() =>
					expect(linkNames(text, found)).toStartWith(
						"[gridcn](/libraries/gridcn) "
					)
				);
			}
		},
		ALL_MS
	);
});
