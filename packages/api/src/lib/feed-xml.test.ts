import { describe, expect, it } from "bun:test";
import { escapeXml, withRef } from "./feed-xml.ts";

describe("links in the feed", () => {
	it("adds the ref to a plain address and to one with a query or a hash", () => {
		expect(withRef("https://example.com/a")).toBe(
			"https://example.com/a?ref=updatenight"
		);
		expect(withRef("https://example.com/watch?v=abc")).toBe(
			"https://example.com/watch?v=abc&ref=updatenight"
		);
		expect(withRef("https://example.com/a#part")).toBe(
			"https://example.com/a?ref=updatenight#part"
		);
	});

	it("returns an address it cannot parse as it is", () => {
		expect(withRef("not an address")).toBe("not an address");
	});
});

describe("text in the feed", () => {
	it("escapes the five characters XML reserves", () => {
		expect(escapeXml(`<a> & "b" 'c'`)).toBe(
			"&lt;a&gt; &amp; &quot;b&quot; &apos;c&apos;"
		);
	});

	it("leaves out characters XML does not allow and keeps the rest", () => {
		expect(escapeXml("New\u0000 mod\u000bel\u001f\uffff\t\n\u{1f680}")).toBe(
			"New model\t\n\u{1f680}"
		);
	});
});
