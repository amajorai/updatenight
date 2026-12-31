import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NewsEmpty } from "./news-empty";

describe("NewsEmpty", () => {
	test("a page past the last one links the first page of the same filter", () => {
		const html = renderToStaticMarkup(
			<NewsEmpty category="deprecation" total={22} />
		);
		expect(html).toContain("No news on this page");
		expect(html).toContain('href="/news?category=deprecation"');
		expect(html).not.toContain("No news yet");
	});

	test("a filter that finds nothing links all news", () => {
		const html = renderToStaticMarkup(
			<NewsEmpty category="funding" origin="curated" total={0} />
		);
		expect(html).toContain("No news with this filter");
		expect(html).toContain('href="/news"');
		expect(html).not.toContain("No news yet");
	});

	test("a site without news says there is none yet", () => {
		const html = renderToStaticMarkup(<NewsEmpty total={0} />);
		expect(html).toContain("No news yet");
		expect(html).not.toContain("href=");
	});
});
