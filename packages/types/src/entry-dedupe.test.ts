import { describe, expect, test } from "bun:test";
import {
	entryDedupeKeys,
	entryNameKey,
	groupByKeys,
	siteKey,
	urlSpellings,
} from "./entry-dedupe.ts";

describe("entryNameKey", () => {
	test("keeps letters and digits only, in lower case", () => {
		expect(entryNameKey("Zen Browser")).toBe("zenbrowser");
		expect(entryNameKey("zen-browser")).toBe("zenbrowser");
		expect(entryNameKey("Café.AI 2")).toBe("cafeai2");
		expect(entryNameKey(undefined)).toBe("");
	});
});

describe("siteKey", () => {
	test("uses the registrable domain", () => {
		expect(siteKey("https://docs.zen-browser.app/guide")).toBe(
			"zen-browser.app"
		);
		expect(siteKey("https://www.papra.app/en")).toBe("papra.app");
		expect(siteKey("https://demo.papra.app")).toBe("papra.app");
		expect(siteKey("https://shop.acme.co.uk/x")).toBe("acme.co.uk");
	});

	test("keeps the tenant on hosting platforms", () => {
		expect(siteKey("https://alice.github.io/tool")).toBe("alice.github.io");
		expect(siteKey("https://my-app.vercel.app")).toBe("my-app.vercel.app");
		expect(siteKey("https://foo.readthedocs.io/en/latest")).toBe(
			"foo.readthedocs.io"
		);
	});

	test("uses owner and repo on code hosts", () => {
		expect(siteKey("https://github.com/Owner/Repo/tree/main")).toBe(
			"github.com/owner/repo"
		);
		expect(siteKey("https://huggingface.co/spaces/a/b")).toBe(
			"huggingface.co/spaces/a"
		);
	});

	test("uses the whole URL for posts", () => {
		expect(siteKey("https://twitter.com/a/status/1?s=20")).toBe(
			"https://x.com/a/status/1"
		);
	});

	test("is null for a non-http URL", () => {
		expect(siteKey("mailto:a@b.c")).toBeNull();
		expect(siteKey("")).toBeNull();
	});
});

describe("entryDedupeKeys", () => {
	test("gives URL keys and a name key per kind", () => {
		expect(
			entryDedupeKeys({
				kind: "tool",
				name: "Firecrawl",
				homepageUrl: "https://www.firecrawl.dev/?ref=updatenight",
				repoUrl: "https://github.com/mendableai/firecrawl.git",
			})
		).toEqual([
			"name:tool:firecrawl@firecrawl.dev",
			"url:tool:https://github.com/mendableai/firecrawl",
		]);
		expect(
			entryDedupeKeys({
				kind: "tool",
				name: "Firecrawl",
				homepageUrl: "https://www.firecrawl.dev/?ref=updatenight",
			})
		).toEqual([
			"name:tool:firecrawl@firecrawl.dev",
			"url:tool:https://firecrawl.dev",
		]);
	});

	test("two repos behind one company site do not clash", () => {
		const firecrawl = entryDedupeKeys({
			kind: "tool",
			name: "Firecrawl",
			homepageUrl: "https://firecrawl.dev",
			repoUrl: "https://github.com/mendableai/firecrawl",
		});
		const webAgent = entryDedupeKeys({
			kind: "tool",
			name: "Web Agent",
			homepageUrl: "https://firecrawl.dev",
			repoUrl: "https://github.com/firecrawl/web-agent",
		});
		expect(firecrawl?.some((key) => webAgent?.includes(key))).toBe(false);
	});

	test("same name on the same site gives the same name key", () => {
		const a = entryDedupeKeys({
			kind: "tool",
			name: "Papra",
			homepageUrl: "https://papra.app/en",
		});
		const b = entryDedupeKeys({
			kind: "tool",
			name: "papra",
			homepageUrl: "https://demo.papra.app",
		});
		expect(a?.filter((key) => b?.includes(key))).toEqual([
			"name:tool:papra@papra.app",
		]);
	});

	test("same name on another site does not clash", () => {
		const a = entryDedupeKeys({
			kind: "tool",
			name: "Zero",
			homepageUrl: "https://zero.email",
		});
		const b = entryDedupeKeys({
			kind: "tool",
			name: "Zero",
			homepageUrl: "https://github.com/someone/zero",
		});
		expect(a?.some((key) => b?.includes(key))).toBe(false);
	});

	test("a folder of a shared repo does not take the repo as its key", () => {
		const keys = entryDedupeKeys({
			kind: "mcp",
			name: "Fetch",
			homepageUrl:
				"https://github.com/modelcontextprotocol/servers/tree/main/src/fetch",
			repoUrl: "https://github.com/modelcontextprotocol/servers",
		});
		expect(keys).not.toContain(
			"url:mcp:https://github.com/modelcontextprotocol/servers"
		);
	});

	test("components and entries without a URL have no keys", () => {
		expect(
			entryDedupeKeys({
				kind: "component",
				name: "Button",
				homepageUrl: "https://ui.example.com/button",
			})
		).toBeUndefined();
		expect(
			entryDedupeKeys({ kind: "tool", name: "X", homepageUrl: "nope" })
		).toBeUndefined();
	});
});

describe("urlSpellings", () => {
	test("covers the stored spellings of one page", () => {
		const spellings = urlSpellings("https://www.Example.com/app/?utm_source=x");
		expect(spellings).toContain("https://example.com/app");
		expect(spellings).toContain("https://example.com/app/");
		expect(spellings).toContain("https://www.example.com/app");
		expect(spellings).toContain("http://example.com/app");
		expect(urlSpellings("")).toEqual([]);
	});
});

describe("groupByKeys", () => {
	test("joins items that share any key, transitively", () => {
		const groups = groupByKeys(
			[
				{ id: "a", keys: ["1"] },
				{ id: "b", keys: ["1", "2"] },
				{ id: "c", keys: ["2"] },
				{ id: "d", keys: ["3"] },
				{ id: "e", keys: undefined },
			],
			(item) => item.keys
		);
		expect(groups.map((group) => group.map((item) => item.id))).toEqual([
			["a", "b", "c"],
		]);
	});
});
