import { describe, expect, it } from "bun:test";
import {
	type DirectoryCandidate,
	findDuplicate,
	linkPattern,
	slugify,
	urlKey,
} from "./tool-request-dedupe.ts";

const listed: DirectoryCandidate[] = [
	{
		_id: "e1",
		kind: "tool",
		name: "Vector Search",
		slug: "vector-search",
		homepageUrl: "https://www.vectors.example.test/",
	},
	{
		_id: "e2",
		kind: "mcp",
		name: "Repo Server",
		slug: "repo-server",
		homepageUrl: "https://repo.example.test",
		repoUrl: "https://github.com/acme/repo-server",
	},
];

describe("urlKey", () => {
	it("drops scheme, www, case, query, hash, index page and trailing slashes", () => {
		expect(urlKey("https://WWW.Example.test/Docs/index.html?x=1#top")).toBe(
			"example.test/docs"
		);
		expect(urlKey("http://example.test/")).toBe("example.test");
		expect(urlKey("https://example.test")).toBe("example.test");
	});

	it("keeps only owner/repo on a code host", () => {
		expect(urlKey("https://github.com/Acme/Repo.git")).toBe(
			"github.com/acme/repo"
		);
		expect(urlKey("https://github.com/acme/repo/tree/main/src")).toBe(
			"github.com/acme/repo"
		);
	});

	it("refuses anything that is not an http(s) address", () => {
		expect(urlKey("not a url")).toBeNull();
		expect(urlKey("ftp://example.test/file")).toBeNull();
		expect(urlKey("javascript:alert(1)")).toBeNull();
	});

	it("does not throw on a malformed escape", () => {
		expect(urlKey("https://example.test/%E0%A4%A")).toBe(
			"example.test/%e0%a4%a"
		);
	});
});

describe("slugify", () => {
	it("makes the slug the directory would use", () => {
		expect(slugify("  Vector Search!  ")).toBe("vector-search");
		expect(slugify("C++ & Rust")).toBe("c-rust");
		expect(slugify("---")).toBe("");
	});
});

describe("findDuplicate", () => {
	it("matches a listed homepage whatever the form of the link", () => {
		expect(
			findDuplicate(listed, { url: "http://vectors.example.test/index.html" })
		).toEqual({
			entryId: "e1",
			kind: "tool",
			name: "Vector Search",
			slug: "vector-search",
		});
	});

	it("matches a listed repository", () => {
		expect(
			findDuplicate(listed, {
				url: "https://github.com/ACME/repo-server/issues",
			})?.slug
		).toBe("repo-server");
	});

	it("falls back to the slug of the requested name", () => {
		expect(
			findDuplicate(listed, {
				name: "vector search",
				url: "https://other.example.test",
			})?.entryId
		).toBe("e1");
	});

	it("finds nothing for a new link with a new name", () => {
		expect(
			findDuplicate(listed, {
				name: "New Thing",
				url: "https://new.example.test",
			})
		).toBeNull();
		expect(
			findDuplicate(listed, { name: "V", url: "https://new.example.test" })
		).toBeNull();
	});

	it("does not treat another page on the same site as the same entry", () => {
		expect(
			findDuplicate(listed, { url: "https://vectors.example.test/blog" })
		).toBeNull();
	});
});

describe("linkPattern", () => {
	it("matches the host and its pages, not a longer host", () => {
		const pattern = linkPattern("example.test/docs");
		expect(pattern.test("https://example.test/anything")).toBe(true);
		expect(pattern.test("http://www.EXAMPLE.test")).toBe(true);
		expect(pattern.test("https://example.testing.evil")).toBe(false);
	});

	it("matches owner/repo on a code host", () => {
		const pattern = linkPattern("github.com/acme/repo");
		expect(pattern.test("https://github.com/acme/repo")).toBe(true);
		expect(pattern.test("https://github.com/acme/repo/tree/main")).toBe(true);
		expect(pattern.test("https://github.com/acme/repository")).toBe(false);
		expect(pattern.test("https://github.com/other/repo")).toBe(false);
	});

	it("escapes the key, so a dot is only a dot", () => {
		expect(linkPattern("a.b").test("https://axb")).toBe(false);
	});
});
