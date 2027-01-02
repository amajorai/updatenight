import { describe, expect, it } from "bun:test";
import {
	linkNames,
	namedLinks,
	namesIn,
	parseNameLinks,
	writtenLinks,
} from "./agent-links.ts";

const found = namedLinks({
	results: [
		{ kind: "tool", name: "Vector Atlas", path: "/tools/vector-atlas" },
		{ kind: "tool", name: "Vector", path: "/tools/vector" },
		{ kind: "component-library", name: "gridcn", path: "/libraries/gridcn" },
		{ kind: "component", name: "Button", path: "/libraries/gridcn/button" },
		{ kind: "skill", name: "No page", path: null },
	],
});

describe("the names in an answer", () => {
	it("links an answer without links, each name once", () => {
		expect(
			linkNames(
				"**gridcn** has grids.\n\n- Vector Atlas: a map\n- Vector: a shape\n\ngridcn and Vector Atlas are free.",
				found
			)
		).toBe(
			"**[gridcn](/libraries/gridcn)** has grids.\n\n- [Vector Atlas](/tools/vector-atlas): a map\n- [Vector](/tools/vector): a shape\n\ngridcn and Vector Atlas are free."
		);
	});

	it("links a name in a table, a heading, code marks and at a sentence start", () => {
		expect(
			linkNames("| Tool | Use |\n| --- | --- |\n| Vector | x |", found)
		).toBe("| Tool | Use |\n| --- | --- |\n| [Vector](/tools/vector) | x |");
		expect(linkNames("### Vector's use", found)).toBe(
			"### [Vector](/tools/vector)'s use"
		);
		expect(linkNames("Try `gridcn`.", found)).toBe(
			"Try [`gridcn`](/libraries/gridcn)."
		);
		expect(linkNames("Gridcn is new.", found)).toBe(
			"[Gridcn](/libraries/gridcn) is new."
		);
	});

	it("leaves links, code, addresses and other words alone", () => {
		for (const text of [
			"[Vector](/tools/vector) and Vector again",
			"[**gridcn**](/libraries/gridcn), then gridcn",
			"```sh\nnpx gridcn add\n```",
			"Run `npx gridcn add`",
			"https://gridcn.test/gridcn",
			"Vectors, gridcn-ui, my/gridcn and gridcn.dev",
			"No page here",
			"See [gridcn",
			"See [the docs of gridcn](https://x.te",
			"```\nVector",
		]) {
			expect(linkNames(text, found)).toBe(text);
		}
	});

	it("links an everyday word only when it stands out", () => {
		const text = "Press the Button now.";
		expect(linkNames(text, found)).toBe(text);
		expect(linkNames("Use **Button** here.", found)).toBe(
			"Use **[Button](/libraries/gridcn/button)** here."
		);
		expect(linkNames("- Button: press it", found)).toBe(
			"- [Button](/libraries/gridcn/button): press it"
		);
	});

	it("leaves a name of two pages as text, unless one was opened", () => {
		const two = [
			{ name: "Twin Peak", path: "/tools/twin-peak" },
			{ name: "Twin Peak", path: "/mcp/twin-peak" },
		];
		expect(linkNames("Twin Peak", namedLinks(two))).toBe("Twin Peak");
		expect(linkNames("Twin Peak", namedLinks(two, { entry: two[1] }))).toBe(
			"[Twin Peak](/mcp/twin-peak)"
		);
	});

	it("links stories, people and tools outside the directory", () => {
		const links = namedLinks(
			{ news: [{ path: "/news/1", title: "A new grid is out" }] },
			{ posts: [{ author: "Ada Example (@ada)", path: "/posts/1" }] },
			{
				results: [
					{ name: "acme/mail-kit", url: "https://github.com/acme/mail-kit" },
					{ name: "unsafe-kit", url: "http://unsafe.test" },
				],
			}
		);
		expect(
			linkNames(
				"A new grid is out, says Ada Example. Try mail-kit, not unsafe-kit.",
				links
			)
		).toBe(
			"[A new grid is out](/news/1), says [Ada Example](/people/ada). Try [mail-kit](https://github.com/acme/mail-kit), not unsafe-kit."
		);
		expect(linkNames("Ask @ada", links)).toBe("Ask [@ada](/people/ada)");
	});

	it("keeps count over the parts of one answer", () => {
		const used = new Set<string>();
		expect(linkNames("gridcn", found, used)).toBe(
			"[gridcn](/libraries/gridcn)"
		);
		expect(linkNames("gridcn", found, used)).toBe("gridcn");
	});

	it("takes the names a task linked, and only safe saved links", () => {
		expect(
			linkNames(
				"Mail Forge fits.",
				writtenLinks("Found [**Mail Forge**](/tools/mail-forge).")
			)
		).toBe("[Mail Forge](/tools/mail-forge) fits.");
		const saved = { links: namesIn("gridcn", found) };
		expect(parseNameLinks(JSON.parse(JSON.stringify(saved)))).toHaveLength(1);
		expect(
			parseNameLinks({
				links: [
					{ href: "javascript:alert(1)", name: "gridcn", rank: 1 },
					{ href: "//other.test", name: "gridcn", rank: 1 },
					"gridcn",
				],
			})
		).toEqual([]);
		expect(parseNameLinks(null)).toEqual([]);
	});
});

// The patterns these were read with before. They are slow on long texts, so
// they only run here, on short ones, to prove the results are equal.
const AUTHOR_BEFORE = /^(.*?)\s*\(@([A-Za-z0-9_-]+)\)$/;
const LINK_BEFORE = /\[([^\]\n]+)\]\(([^()\s]+)\)/g;
const EMPHASIS_BEFORE = /^[*_`]+|[*_`]+$/g;
const OWN_PAGE = /^\/(?![/\\])/;

function authorBefore(value: string): string[] {
	const [, name = "", handle = ""] = AUTHOR_BEFORE.exec(value.trim()) ?? [];
	return handle ? [`@${handle}`, name].filter((text) => text.length > 1) : [];
}

function writtenBefore(text: string): string[] {
	return [...text.matchAll(LINK_BEFORE)]
		.filter(([, , address = ""]) => OWN_PAGE.test(address))
		.map(([, label = ""]) => label.replace(EMPHASIS_BEFORE, ""))
		.filter((name) => name.length > 1);
}

const MOST_SIGNS = 12;
const STEP = 48_271;
const ROUND = 2_147_483_647;

/** The same mixed texts on every run. */
function mixedTexts(signs: string[], count: number): string[] {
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

const namesOf = (links: { name: string }[]) => links.map(({ name }) => name);
const LONG = 100_000;
const AT_ONCE_MS = 2000;
const ALL_MS = 30_000;

function atOnce(run: () => unknown) {
	const start = performance.now();
	run();
	expect(performance.now() - start).toBeLessThan(AT_ONCE_MS);
}

describe("the names read from odd and long texts", () => {
	it("reads an author as before", () => {
		const authors = [
			"Ada Example (@ada)",
			"Ada   \t (@ada-1_x)",
			"(@ada)",
			"Ada (Example) (@ada)",
			"Ada (@ada) (@bob)",
			"Ada (@ada",
			"Ada (@)",
			"Ada (@a da)",
			"Ada @ada)",
			"Ada\nExample (@ada)",
			"Ada \n (@ada)",
			"Ada (@ada) ",
			...mixedTexts(
				["(@", ")", "(", "@", "ada", "B", "-", " ", "\n", "\r", "\t", "é."],
				3000
			),
		];
		for (const author of authors) {
			expect([author, namesOf(namedLinks({ author }))]).toEqual([
				author,
				authorBefore(author),
			]);
		}
	});

	it("reads the links of a text as before", () => {
		const texts = [
			"Found [**Mail Forge**](/tools/mail-forge).",
			"[a b](/x) [[cd](/y) [ef]gh](/z) [ij]\n(/k) [lm](/n o) [pq](/r(s))",
			"[__`code`__](/x) [***](/y) [*a](/z) [ab](//other) [ab](x)",
			...mixedTexts(
				["[", "]", "(", ")", "/a", "//", "ab", "*", "_", "`", " ", "\n", "\\"],
				5000
			),
		];
		for (const text of texts) {
			expect([text, namesOf(writtenLinks(text))]).toEqual([
				text,
				writtenBefore(text),
			]);
		}
	});

	it("keeps a label whole when the name has brackets or backslashes", () => {
		const links = namedLinks(
			{ name: "a[b]", path: "/tools/one" },
			{ name: "c\\]d", path: "/tools/two" },
			{ name: "e\\", path: "/tools/three" },
			{ name: "f\\g", path: "/tools/four" }
		);
		expect(linkNames("a[b] c\\]d e\\ f\\g", links)).toBe(
			"[a\\[b\\]](/tools/one) [c\\]d](/tools/two) [e\\\\](/tools/three) [f\\g](/tools/four)"
		);
	});

	it(
		"reads a long text of one repeated sign at once",
		() => {
			for (const end of ["", ")"]) {
				const author = `a${" ".repeat(LONG)}b (@ada${end}`;
				atOnce(() =>
					expect(namesOf(namedLinks({ author }))).toEqual(end ? ["@ada"] : [])
				);
			}
			atOnce(() => namedLinks({ author: `${"(@".repeat(LONG)})` }));
			for (const sign of ["[", "[\\", "[a](", "[a]", "*", "[a**"]) {
				atOnce(() => writtenLinks(sign.repeat(LONG)));
			}
			const marks = `[a${"*".repeat(LONG)}b](/tools/one)`;
			atOnce(() => expect(namesOf(writtenLinks(marks))).toHaveLength(0));
			const found = namedLinks({ name: "gridcn", path: "/libraries/gridcn" });
			atOnce(() =>
				expect(linkNames(`gridcn ${marks}`, found)).toBe(
					`[gridcn](/libraries/gridcn) ${marks}`
				)
			);
		},
		ALL_MS
	);
});
