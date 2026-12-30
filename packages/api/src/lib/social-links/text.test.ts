import { describe, expect, it } from "bun:test";
import { fitText, linkFacets, linksIn, plainPostText } from "./text.ts";

const URL_BACK = "https://updatenight.test/posts/1";
const BLUESKY = { characters: 300, maxBytes: 3000 };
const segments = new Intl.Segmenter("en", { granularity: "grapheme" });
const count = (text: string) => [...segments.segment(text)].length;

describe("plainPostText", () => {
	it("takes the Markdown marks away", () => {
		expect(
			plainPostText("**Bold** and _soft_ and ~~gone~~\n\n- one\n- two\n> said")
		).toBe("Bold and soft and gone\n\n• one\n• two\nsaid");
	});

	it("keeps a link's words and address", () => {
		expect(plainPostText("[Docs](https://a.test/x_y_z)")).toBe(
			"Docs (https://a.test/x_y_z)"
		);
		expect(plainPostText("https://a.test/a_b_c")).toBe("https://a.test/a_b_c");
	});

	it("keeps the name of a mention, not where it leads", () => {
		expect(plainPostText("Hi [@Ada \\*L\\*](user://ada_l-1), **look**")).toBe(
			"Hi @Ada *L*, look"
		);
	});

	it("keeps escaped marks and names with underscores", () => {
		expect(plainPostText("2 \\* 3 is snake_case_name")).toBe(
			"2 * 3 is snake_case_name"
		);
	});
});

describe("fitText", () => {
	it("puts the link under a short text", () => {
		expect(fitText("Hi", URL_BACK, BLUESKY)).toBe(`Hi\n\n${URL_BACK}`);
	});

	it("cuts at a word and stays within the limit", () => {
		const text = fitText("wonderful ".repeat(60).trim(), URL_BACK, BLUESKY);
		expect(count(text)).toBeLessThanOrEqual(300);
		expect(text).toEndWith(`wonderful…\n\n${URL_BACK}`);
	});

	it("counts an emoji family as one and never splits it", () => {
		const family = "👩‍👩‍👧‍👦";
		const fits = fitText(family.repeat(100), URL_BACK, {
			characters: 300,
		});
		expect(fits).toStartWith(family.repeat(100));
		const cut = fitText(family.repeat(400), URL_BACK, BLUESKY);
		expect(new TextEncoder().encode(cut).byteLength).toBeLessThanOrEqual(3000);
		expect(cut.split("…")[0]?.replaceAll(family, "")).toBe("");
	});

	it("never cuts an address in half", () => {
		const link = `https://a.test/${"p".repeat(80)}`;
		const text = fitText(`${"a ".repeat(120)}${link}`, URL_BACK, BLUESKY);
		expect(text).not.toContain("https://a.test/");
		expect(linksIn(text).map((found) => found.url)).toEqual([URL_BACK]);
	});

	it("counts an address as the network does", () => {
		const link = `https://a.test/${"p".repeat(400)}`;
		expect(
			fitText(link, URL_BACK, { characters: 500, linkCost: 23 })
		).toStartWith(link);
	});
});

describe("linkFacets", () => {
	it("counts in UTF-8 bytes and leaves the full stop out", () => {
		const text = "Zoë 🎉 https://a.test/b. Bye";
		const [facet] = linkFacets(text);
		const bytes = new TextEncoder().encode(text);
		expect(
			new TextDecoder().decode(
				bytes.slice(facet?.index.byteStart, facet?.index.byteEnd)
			)
		).toBe("https://a.test/b");
		expect(facet?.features[0]?.uri).toBe("https://a.test/b");
	});
});
