import { describe, expect, it } from "bun:test";
import { readJson, readLimited } from "./feed-fetch.ts";
import { markdownSummary, plainLine, webAddress } from "./feed-text.ts";

const RIGHT_TO_LEFT = String.fromCharCode(0x20_2e);

describe("text of a feed", () => {
	it("is one line without control or direction characters", () => {
		expect(plainLine(` a\u0000b\n\tc${RIGHT_TO_LEFT}d `, 50)).toBe("a b cd");
	});

	it("is cut at its limit", () => {
		expect(plainLine("a".repeat(50), 10)).toBe(`${"a".repeat(9)}…`);
		expect(plainLine("abc", 3)).toBe("abc");
	});

	it("keeps the words of Markdown and drops its marks", () => {
		const text = [
			"### Summary",
			"The **parser** of [acme](https://acme.test/x) reads `<= 1.2` wrong.",
			"```js",
			"run()",
			"```",
			"- <img src=x onerror=alert(1)> Update now",
		].join("\r\n");
		expect(markdownSummary(text, 200)).toBe(
			"The parser of acme reads <= 1.2 wrong. Update now"
		);
	});
});

describe("links of a feed", () => {
	it("are web addresses without a login only", () => {
		expect(webAddress("https://acme.test/a", 100)).toBe("https://acme.test/a");
		expect(webAddress("javascript:alert(1)", 100)).toBeNull();
		expect(webAddress("https://me:pw@acme.test/", 100)).toBeNull();
		expect(webAddress("nonsense", 100)).toBeNull();
		expect(webAddress(`https://acme.test/${"a".repeat(100)}`, 100)).toBeNull();
	});
});

describe("the body of an answer", () => {
	it("is read up to its limit", async () => {
		expect(await readLimited(new Response("hello"), 5)).toBe("hello");
		expect(await readLimited(new Response("hello!"), 5)).toBeNull();
	});

	it("is null when it is not JSON", async () => {
		expect(await readJson(new Response('{"a":1}'), 100)).toEqual({ a: 1 });
		expect(await readJson(new Response("<html>"), 100)).toBeNull();
	});
});
