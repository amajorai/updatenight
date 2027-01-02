import { describe, expect, test } from "bun:test";
import {
	attribute,
	decodeEntities,
	htmlToText,
	readPageMeta,
} from "./page-text.ts";

// The patterns a page was read with before. They are slow on long pages, so
// they only run here, on short ones, to prove the results are equal.
const COMMENT_BEFORE = /<!--[\s\S]*?-->/g;
const HIDDEN_BEFORE =
	/<(script|style|noscript|svg|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi;
const BLOCK_TAG_BEFORE =
	/<\/?(p|div|br|li|ul|ol|h[1-6]|section|article|header|footer|tr|td|pre|blockquote)\b[^>]*>/gi;
const TAG_BEFORE = /<[^>]+>/g;
const SPACES_BEFORE = /[ \t\f\v\u00a0]+/g;
const NEWLINES_BEFORE = /\s*\n\s*/g;
const META_BEFORE = /<meta\b[^>]*>/gi;
const TITLE_BEFORE = /<title\b[^>]*>([\s\S]*?)<\/title>/i;

const textBefore = (html: string) =>
	decodeEntities(
		html
			.replace(COMMENT_BEFORE, " ")
			.replace(HIDDEN_BEFORE, " ")
			.replace(BLOCK_TAG_BEFORE, "\n")
			.replace(TAG_BEFORE, " ")
	)
		.replace(SPACES_BEFORE, " ")
		.replace(NEWLINES_BEFORE, "\n")
		.trim();

const titleBefore = (html: string) =>
	decodeEntities(TITLE_BEFORE.exec(html)?.[1]?.trim() ?? "") || undefined;

function descriptionBefore(html: string): string | undefined {
	for (const tag of html.match(META_BEFORE) ?? []) {
		const content = attribute(tag, "content");
		if (attribute(tag, "name")?.toLowerCase() === "description" && content) {
			return content;
		}
	}
}

const MOST_SIGNS = 14;
const STEP = 48_271;
const ROUND = 2_147_483_647;

/** The same mixed pages on every run. */
function mixedPages(signs: string[], count: number): string[] {
	let seed = count;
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

const PAGE = "https://example.com/page";
const LONG = 100_000;
const AT_ONCE_MS = 2000;
const ALL_MS = 30_000;

function atOnce(run: () => unknown) {
	const start = performance.now();
	run();
	expect(performance.now() - start).toBeLessThan(AT_ONCE_MS);
}

describe("the text of a page", () => {
	test("leaves out comments, unseen elements and tags", () => {
		expect(
			htmlToText(
				"<!-- a --><h1>One</h1><SCRIPT type=x>two</script><p>Three <b>four</b></p><svg><p>five</p></svg>six"
			)
		).toBe("One\nThree four\nsix");
	});

	test("reads odd pages as before", () => {
		for (const html of [
			"",
			"plain",
			"a<!-->b-->c<!--d",
			"a<!--b--><!--c-->d-->e",
			"<script>a<script>b</script>c</script>d",
			"<script>a</style>b<style>c</script>d</style>e",
			"<style>a</STYLE >b<svg/>c</svg>d",
			"<scripts>a</scripts><script-x>b</script>c",
			"a<script b",
			"a<p>b<p c",
			"<<b>> <> < a > <",
			"a \r\n\t b\n\n\u00a0c \r d\u2028\ne\n",
			"\n \n",
			"<td>a</td><td>b</td>&lt;p&gt;",
		]) {
			expect([html, htmlToText(html)]).toEqual([html, textBefore(html)]);
		}
	});

	test("reads mixed pages as before", () => {
		const signs = [
			"<",
			">",
			"<!--",
			"-->",
			"<!-->",
			"<script",
			"<script>",
			"</script>",
			"</SCRIPT>",
			"<STYLE x>",
			"</style>",
			"<svg>",
			"</svg>",
			"<p",
			"<p>",
			"</div>",
			"<br/>",
			"<b>",
			"<>",
			"<td x",
			"a",
			"b c",
			" ",
			"\n",
			"\r",
			"\t",
			"\u00a0",
			"&amp;",
			"&#39;",
		];
		for (const html of mixedPages(signs, 6000)) {
			expect([html, htmlToText(html)]).toEqual([html, textBefore(html)]);
		}
	});

	test("reads the title and the meta tags as before", () => {
		const titles = mixedPages(
			[
				"<title",
				"<title>",
				"<TITLE a>",
				"</title>",
				"</TITLE>",
				"<titles>",
				">",
				"<",
				" x ",
				"\n",
				"&amp;",
			],
			3000
		);
		for (const html of titles) {
			expect([html, readPageMeta(html, PAGE).title]).toEqual([
				html,
				titleBefore(html),
			]);
		}
		const metas = mixedPages(
			[
				"<meta ",
				"<meta",
				"<META ",
				"<metal ",
				'name="description" ',
				"name=description ",
				'content="x y" ',
				"content='z' ",
				"content=w",
				">",
				"<",
				" ",
				"a",
				"\n",
			],
			3000
		);
		for (const html of metas) {
			expect([html, readPageMeta(html, PAGE).description]).toEqual([
				html,
				descriptionBefore(html),
			]);
		}
	});

	test(
		"reads a long page of one repeated sign at once",
		() => {
			const names = [
				"script",
				"style",
				"noscript",
				"svg",
				"template",
				"iframe",
			];
			for (const sign of [
				"<!--",
				"<!-- -->",
				"<script>",
				"<script",
				names.map((name) => `<${name}>`).join(""),
				"<script></style>",
				"<p ",
				"<",
				"<>",
				"<a",
				"\r",
				" \n",
				"&#",
				"<meta ",
				"<title>",
				"<title",
			]) {
				const html = `a${sign.repeat(LONG)}b`;
				atOnce(() => htmlToText(html));
				atOnce(() => htmlToText(`${html}>`));
				atOnce(() => readPageMeta(html, PAGE));
				atOnce(() => readPageMeta(`${html}>`, PAGE));
			}
			const returns = `a${"\r".repeat(LONG)}b`;
			expect(htmlToText(returns, returns.length)).toBe(returns);
			expect(htmlToText(`a${"<!--".repeat(LONG)}-->b`)).toBe("a b");
		},
		ALL_MS
	);
});
