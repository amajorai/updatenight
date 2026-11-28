import { describe, expect, test } from "bun:test";
import {
	absoluteUrl,
	breadcrumbJsonLd,
	entryJsonLd,
	serializeJsonLd,
} from "./json-ld";
import { SITE_URL } from "./site";

describe("serializeJsonLd", () => {
	test("entry text cannot close the script element", () => {
		const out = serializeJsonLd({
			name: "</script><script>alert(1)</script>",
		});
		expect(out).not.toContain("<");
		expect(out).not.toContain(">");
		expect(out.toLowerCase()).not.toContain("</script");
		expect(out).toContain("\\u003c/script\\u003e");
	});

	test("escapes comment openers, ampersands and line separators", () => {
		const out = serializeJsonLd({ text: "<!-- a & b \u2028 c \u2029" });
		expect(out).not.toContain("<!--");
		expect(out).not.toContain("&");
		expect(out).not.toContain("\u2028");
		expect(out).not.toContain("\u2029");
	});

	test("parses back to the same data", () => {
		const data = {
			name: "A <b>bold</b> & 'quoted' \"tool\"",
			nested: { list: ["</script>", "\u2028"] },
		};
		expect(JSON.parse(serializeJsonLd(data))).toEqual(data);
	});
});

describe("JSON-LD builders", () => {
	test("absoluteUrl uses the site origin", () => {
		expect(absoluteUrl("/")).toBe(SITE_URL);
		expect(absoluteUrl("/tools/x")).toBe(`${SITE_URL}/tools/x`);
	});

	test("breadcrumbJsonLd numbers the items from 1", () => {
		const data = breadcrumbJsonLd([
			{ name: "Home", path: "/" },
			{ name: "Tools", path: "/tools" },
		]);
		expect(data.itemListElement.map((item) => item.position)).toEqual([1, 2]);
		expect(data.itemListElement[1]?.item).toBe(`${SITE_URL}/tools`);
	});

	test("entryJsonLd marks applications with a category", () => {
		const data = entryJsonLd({
			type: "SoftwareApplication",
			name: "X",
			path: "/tools/x",
		});
		expect(data).toMatchObject({
			"@type": "SoftwareApplication",
			applicationCategory: "DeveloperApplication",
			url: `${SITE_URL}/tools/x`,
		});
	});
});
