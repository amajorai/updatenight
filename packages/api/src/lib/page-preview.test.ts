import { describe, expect, it } from "bun:test";
import { pagePreview } from "./page-preview.ts";

const URL_OF_PAGE = "https://site.example.test/a";

describe("pagePreview", () => {
	it("reads the tags in any order and quote, with entities decoded", () => {
		expect(
			pagePreview(
				URL_OF_PAGE,
				`<META content="Ada's &amp; Ben's" property="og:title">
				<meta name='description' content='Two "tools"'>
				<meta property="og:image" content="/cover.png">`
			)
		).toEqual({
			ogTitle: "Ada's & Ben's",
			ogDescription: 'Two "tools"',
			ogImage: "https://site.example.test/cover.png",
		});
	});

	it("decodes hex and decimal codes", () => {
		expect(
			pagePreview(
				URL_OF_PAGE,
				'<meta property="og:title" content="Ada&#x27;s &#38; Ben&#39;s">'
			).ogTitle
		).toBe("Ada's & Ben's");
	});

	it("falls back to the title tag, and to nothing", () => {
		expect(
			pagePreview(URL_OF_PAGE, "İ<title lang=en> Plain </title>").ogTitle
		).toBe("Plain");
		expect(pagePreview(URL_OF_PAGE, "<p>Nothing</p>")).toEqual({
			ogTitle: null,
			ogDescription: null,
			ogImage: null,
		});
	});

	it("drops a picture that is no web address", () => {
		expect(
			pagePreview(
				URL_OF_PAGE,
				'<meta property="og:image" content="javascript:alert(1)">'
			).ogImage
		).toBeNull();
	});

	it("reads a page with many unfinished tags", () => {
		const started = performance.now();
		pagePreview(URL_OF_PAGE, "<meta property=".repeat(17_000));
		expect(performance.now() - started).toBeLessThan(1000);
	});
});
