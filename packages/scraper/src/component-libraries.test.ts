import { describe, expect, it, test } from "bun:test";
import {
	assertPublicHttpsUrl,
	type ComponentPageMetadata,
	chooseComponentPreview,
	parseComponentLibraryIndex,
	pinnedLookup,
} from "./component-libraries.ts";

describe("component library scrape helpers", () => {
	it("discovers unique direct child pages from the same component index", () => {
		const index = parseComponentLibraryIndex(
			"https://ui.example.com/docs/components",
			`<h1>Components</h1>
			<meta property="og:description" content="A component catalog">
			<a href="/docs/components/button">Button</a>
			<a href="/docs/components/button/">Button again</a>
			<a href="/docs/components/accordion">Accordion</a>
			<a href="/docs/components/nested/menu">Nested page</a>
			<a href="https://other.example/docs/components/input">External</a>
			<a href="/docs/installation">Installation</a>`
		);

		expect(index.title).toBe("Components");
		expect(index.description).toBe("A component catalog");
		expect(index.components).toEqual([
			{
				name: "Button",
				slug: "button",
				url: "https://ui.example.com/docs/components/button",
			},
			{
				name: "Accordion",
				slug: "accordion",
				url: "https://ui.example.com/docs/components/accordion",
			},
		]);
	});

	it("rejects a root URL as a component index", () => {
		expect(() =>
			parseComponentLibraryIndex("https://ui.example.com/", "")
		).toThrow("component index page URL");
	});

	it("rejects insecure and private scrape targets before fetching", async () => {
		for (const url of [
			"http://ui.example.com/docs/components",
			"https://localhost/docs/components",
			"https://127.0.0.1/docs/components",
			"https://10.0.0.4/docs/components",
			"https://169.254.169.254/latest/meta-data",
			"https://[2002:7f00:1::1]/docs/components",
			"https://user:password@ui.example.com/docs/components",
		]) {
			await expect(assertPublicHttpsUrl(url)).rejects.toThrow();
		}
	});

	it("uses registered live demos and component-specific media", () => {
		const page: ComponentPageMetadata = {
			image: "https://cdn.example.com/component.jpg",
		};

		expect(chooseComponentPreview("button", page, true)).toEqual({
			demoId: "button",
			type: "demo",
		});
		expect(chooseComponentPreview("button", page, false)).toEqual({
			type: "image",
			url: "https://cdn.example.com/component.jpg",
		});
		expect(chooseComponentPreview("upload", page, false)).toEqual({
			type: "image",
			url: "https://cdn.example.com/component.jpg",
		});
		expect(chooseComponentPreview("upload", {}, false)).toBeUndefined();
	});
});

test("the pinned lookup answers both the single and the list form", () => {
	const address = { address: "93.184.215.14", family: 4 };
	const lookup = pinnedLookup(address);
	const single: unknown[] = [];
	lookup("example.com", {}, (...args) => single.push(...args));
	expect(single).toEqual([null, "93.184.215.14", 4]);
	const list: unknown[] = [];
	lookup("example.com", { all: true }, (...args) => list.push(...args));
	expect(list).toEqual([null, [address]]);
});
