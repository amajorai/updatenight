import { describe, expect, test } from "bun:test";
import { sourceHost, withRef } from "./news";

describe("withRef", () => {
	test("adds the ref parameter and keeps the rest of the URL", () => {
		expect(withRef("https://example.com/post?id=2")).toBe(
			"https://example.com/post?id=2&ref=updatenight"
		);
	});

	test("returns a bad URL unchanged", () => {
		expect(withRef("not a url")).toBe("not a url");
	});
});

describe("sourceHost", () => {
	test("names the site without www", () => {
		expect(sourceHost("https://www.techcrunch.com/2026/12/02/story")).toBe(
			"techcrunch.com"
		);
		expect(sourceHost("https://blog.cloudflare.com/varlock")).toBe(
			"blog.cloudflare.com"
		);
	});

	test("gives nothing for a bad address", () => {
		expect(sourceHost("not a url")).toBeUndefined();
	});
});
