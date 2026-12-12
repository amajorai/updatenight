import { describe, expect, it } from "bun:test";
import {
	libraryItemInput,
	literalPattern,
	urlKey,
	webUrl,
} from "./library-items.ts";

describe("urlKey", () => {
	it("treats scheme, www., hash and a trailing slash as the same page", () => {
		const key = "example.com/a/b?x=1";
		for (const url of [
			"https://example.com/a/b?x=1",
			"http://www.example.com/a/b/?x=1",
			"https://WWW.Example.com/a/b?x=1#top",
		]) {
			expect(urlKey(url)).toBe(key);
		}
		expect(urlKey("https://example.com/")).toBe("example.com");
	});

	it("keeps the query and the path case apart", () => {
		expect(urlKey("https://example.com/a?x=1")).not.toBe(
			urlKey("https://example.com/a?x=2")
		);
		expect(urlKey("https://example.com/A")).not.toBe(
			urlKey("https://example.com/a")
		);
	});

	it("has no key for an address that is not http or https", () => {
		for (const url of ["javascript:alert(1)", "file:///etc/passwd", "", "x"]) {
			expect(urlKey(url)).toBeNull();
			expect(webUrl(url)).toBeNull();
		}
	});
});

it("escapes a search so it matches literally", () => {
	expect(new RegExp(literalPattern("a.b(c)*")).test("xa.b(c)*y")).toBe(true);
	expect(new RegExp(literalPattern("a.b")).test("axb")).toBe(false);
});

it("trims, lowercases and dedupes tags and fills the optional fields", () => {
	const parsed = libraryItemInput.parse({
		url: " https://example.com/a ",
		title: " A page ",
		type: "article",
		tags: ["AI", "ai ", "rust"],
		note: "",
		folderId: null,
		source: "shortcut",
	});
	expect(parsed).toMatchObject({
		url: "https://example.com/a",
		title: "A page",
		tags: ["ai", "rust"],
		canonicalUrl: null,
		cover: null,
		favicon: null,
		siteName: null,
		entryId: null,
		selection: null,
		imageUrl: null,
		description: "",
	});
});
