import { describe, expect, test } from "bun:test";
import { absoluteUrl } from "../json-ld";
import { articleJsonLd } from "./article-jsonld";

const INPUT = {
	author: { handle: "mara", name: "Mara Chen" },
	cover: null,
	createdAt: "2026-07-01T10:00:00.000Z",
	excerpt: "It took a year.",
	path: "/articles/6750aa11bb22cc33dd44ee66",
	title: "How we shipped dark mode",
};

describe("articleJsonLd", () => {
	test("says who wrote it, and leaves out what is not there", () => {
		const [article] = articleJsonLd(INPUT);
		expect(article).toMatchObject({
			"@type": "Article",
			author: { name: "Mara Chen", url: absoluteUrl("/people/mara") },
			dateModified: INPUT.createdAt,
			datePublished: INPUT.createdAt,
			description: "It took a year.",
			headline: "How we shipped dark mode",
			url: absoluteUrl(INPUT.path),
		});
		expect(JSON.stringify(article)).not.toContain('"image"');
	});

	test("has the cover and the date of the last change", () => {
		const [article] = articleJsonLd({
			...INPUT,
			cover: "https://example.test/cover.png",
			editedAt: "2026-07-02T10:00:00.000Z",
		});
		expect(article).toMatchObject({
			dateModified: "2026-07-02T10:00:00.000Z",
			image: ["https://example.test/cover.png"],
		});
	});
});
