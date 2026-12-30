import { describe, expect, test } from "bun:test";
import { serializeJsonLd } from "../json-ld";
import { SITE_URL } from "../site";
import {
	NEWS_HEADLINE_MAX,
	newsArticleJsonLd,
	newsItemJsonLd,
	storyImageUrls,
} from "./news-article";

const STORY = {
	images: [
		"https://pub.example.r2.dev/news/6b1cc23e8bd92ad86f6a2b17.png",
		"https://pub.example.r2.dev/news/6b1cc23e8bd92ad86f6a2b17.png",
	],
	outletName: "Latent Space",
	path: "/news/6b1cc23e8bd92ad86f6a2b17",
	postedAt: "2026-12-12T01:57:00.000Z",
	sourceUrl: "https://latent.space/p/ainews-trace-act",
	summary: "Two lawmakers introduced the TRACE Act.",
	title: "TRACE Act would require ID to upload or download covered AI models",
	updatedAt: "2026-12-12T10:30:43.094Z",
};

describe("NewsArticle structured data", () => {
	test("carries the story's real headline, dates, picture and publisher", () => {
		const data = newsArticleJsonLd(STORY);
		const url = `${SITE_URL}/news/6b1cc23e8bd92ad86f6a2b17`;
		expect(data).toEqual({
			"@context": "https://schema.org",
			"@type": "NewsArticle",
			headline: STORY.title,
			description: STORY.summary,
			url,
			mainEntityOfPage: { "@type": "WebPage", "@id": url },
			datePublished: "2026-12-12T01:57:00.000Z",
			dateModified: "2026-12-12T10:30:43.094Z",
			image: ["https://pub.example.r2.dev/news/6b1cc23e8bd92ad86f6a2b17.png"],
			author: {
				"@type": "Organization",
				name: "Latent Space",
				url: "https://latent.space",
			},
			sourceOrganization: {
				"@type": "Organization",
				name: "Latent Space",
				url: "https://latent.space",
			},
			publisher: {
				"@type": "Organization",
				"@id": `${SITE_URL}/#organization`,
				name: "Update Night",
				url: SITE_URL,
				logo: {
					"@type": "ImageObject",
					url: `${SITE_URL}/web-app-manifest-512x512.png`,
				},
			},
			isBasedOn: STORY.sourceUrl,
		});
	});

	test("leaves out what the story does not have instead of making it up", () => {
		const data = newsArticleJsonLd({
			...STORY,
			images: ["/relative.png", ""],
			sourceUrl: "not a url",
			summary: "  ",
			updatedAt: undefined,
		});
		expect(data.image).toBeUndefined();
		expect(data.description).toBeUndefined();
		expect(data.isBasedOn).toBeUndefined();
		expect(data.author?.url).toBeUndefined();
		expect(data.sourceOrganization?.name).toBe("Latent Space");
		// No change date: the modified date is the published one.
		expect(data.dateModified).toBe(data.datePublished);
		const json = JSON.parse(serializeJsonLd(data)) as Record<string, unknown>;
		expect(Object.keys(json)).not.toContain("image");
	});

	test("names Update Night for an article compiled here, with its sources", () => {
		const other = "https://press.example/trace-act";
		const data = newsArticleJsonLd({
			...STORY,
			compiledFrom: [STORY.sourceUrl, other, other, "javascript:alert(1)"],
		});
		const updateNight = {
			"@type": "Organization",
			"@id": `${SITE_URL}/#organization`,
			name: "Update Night",
			url: SITE_URL,
		};
		expect(data.author).toEqual(updateNight);
		expect(data.sourceOrganization).toEqual(updateNight);
		expect(data.publisher).toMatchObject(updateNight);
		expect(data.isBasedOn).toEqual([STORY.sourceUrl, other]);
	});

	test("names no author when the outlet is not known", () => {
		const data = newsArticleJsonLd({ ...STORY, outletName: " " });
		expect(data.author).toBeUndefined();
		expect(data.sourceOrganization).toBeUndefined();
		expect(data.publisher.name).toBe("Update Night");
	});

	test("serializes to JSON that cannot close the script element", () => {
		const html = serializeJsonLd(
			newsItemJsonLd({ ...STORY, title: "</script><b>x</b> & more" })
		);
		expect(html).not.toContain("</script");
		const [article] = JSON.parse(html) as { headline: string }[];
		expect(article?.headline).toBe("</script><b>x</b> & more");
	});

	test("never dates a change before the story was posted", () => {
		const data = newsArticleJsonLd({
			...STORY,
			updatedAt: "2026-12-01T00:00:00.000Z",
		});
		expect(data.dateModified).toBe(STORY.postedAt);
		expect(
			newsArticleJsonLd({ ...STORY, postedAt: "soon" }).datePublished
		).toBe(undefined);
	});

	test("keeps long headlines within what Google shows", () => {
		const long = "Word ".repeat(60).trim();
		const { headline } = newsArticleJsonLd({ ...STORY, title: long });
		expect(headline.length).toBeLessThanOrEqual(NEWS_HEADLINE_MAX);
		expect(headline.endsWith("...")).toBe(true);
	});

	test("pictures come from images and video poster frames", () => {
		expect(
			storyImageUrls([
				{ kind: "image", url: "https://a.test/1.png" },
				{
					kind: "video",
					url: "https://a.test/v.mp4",
					poster: "https://a.test/p.jpg",
				},
				{ kind: "embed", url: "https://youtube.com/watch?v=x" },
			])
		).toEqual(["https://a.test/1.png", "https://a.test/p.jpg"]);
	});

	test("the page also gets the News breadcrumb", () => {
		const [article, crumbs] = newsItemJsonLd(STORY);
		expect(article?.["@type"]).toBe("NewsArticle");
		expect(crumbs).toMatchObject({
			"@type": "BreadcrumbList",
			itemListElement: [
				{ name: "Home", item: SITE_URL },
				{ name: "News", item: `${SITE_URL}/news` },
				{ name: STORY.title, item: `${SITE_URL}${STORY.path}` },
			],
		});
	});
});
