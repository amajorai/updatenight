import { describe, expect, it } from "bun:test";
import {
	renderWeeklyDigest,
	type WeeklyDigestInput,
} from "@updatenight/email/templates/newsletter/render";
import type { IssueContent } from "@updatenight/types/newsletter";
import { SITE, weeklyContentFixture } from "./select-fixtures.ts";
import { EM_DASH } from "./select-text.ts";
import { HTML_BYTE_LIMIT, type RenderLinks, renderIssue } from "./template.ts";

const API = "https://api.updatenight.com/api/newsletter";
const HREF_RE = /<a\s[^>]*href="([^"]*)"/g;
const IMG_RE = /<img[^>]*>/g;
const ALT_RE = /alt="([^"]*)"/;
const IMG_SRC_RE = /<img[^>]*src="([^"]*)"/g;

/** Links like a real send: each address tracked by the order it came in. */
function trackedLinks(slug: string, pixel = true) {
	const order: string[] = [];
	const links: RenderLinks = {
		siteUrl: SITE,
		webViewUrl: `${SITE}/newsletter/${slug}`,
		upgradeUrl: `${SITE}/pricing`,
		unsubscribeUrl: `${SITE}/newsletter/unsubscribe?token=abc`,
		preferencesUrl: `${SITE}/newsletter/preferences?token=abc`,
		openPixelUrl: pixel ? `${API}/o/open-token.gif` : null,
		track: (url) => {
			if (!order.includes(url)) {
				order.push(url);
			}
			return `${API}/c/${order.indexOf(url)}`;
		},
	};
	return { links, order };
}

function decode(value: string): string {
	return value
		.replaceAll("&quot;", '"')
		.replaceAll("&#x27;", "'")
		.replaceAll("&#39;", "'")
		.replaceAll("&amp;", "&");
}

function hrefs(html: string): string[] {
	return [...html.matchAll(HREF_RE)].map((match) => decode(match[1] ?? ""));
}

function weekly(content: IssueContent = weeklyContentFixture()) {
	return { content, kind: "weekly" as const, periodKey: "2026-12-05" };
}

describe("renderIssue", () => {
	it("tracks every pick and site link and leaves the way out untracked", async () => {
		const { links, order } = trackedLinks("weekly-2026-12-05");
		const { html } = await renderIssue(weekly(), links);
		const found = new Set(hrefs(html));
		for (const [index] of order.entries()) {
			expect(found.has(`${API}/c/${index}`)).toBe(true);
		}
		const untracked = [...found].filter(
			(href) => !href.startsWith(`${API}/c/`)
		);
		expect(untracked.sort()).toEqual(
			[links.preferencesUrl, links.unsubscribeUrl].sort()
		);
		expect(order).toContain(`${SITE}/pricing`);
		expect(order.at(-1)).toBe(`${SITE}/newsletter/weekly-2026-12-05`);
	});

	it("puts the open pixel last, and only when there is one", async () => {
		const withPixel = await renderIssue(weekly(), trackedLinks("w").links);
		const sources = [...withPixel.html.matchAll(IMG_SRC_RE)].map((m) => m[1]);
		expect(sources.at(-1)).toBe(`${API}/o/open-token.gif`);
		const without = await renderIssue(weekly(), trackedLinks("w", false).links);
		expect(without.html).not.toContain("/o/");
	});

	it("puts the banner above the title, sized and with its words", async () => {
		const banner = {
			alt: 'Weekly digest, 5 December 2026. Top story: "Ora" & more.',
			height: 630,
			url: "https://pictures.example.com/newsletter/weekly-1.jpg",
			width: 1200,
		};
		const { html } = await renderIssue(
			{ ...weekly(), banner },
			trackedLinks("w").links
		);
		const picture = [...html.matchAll(IMG_RE)]
			.map(([tag]) => tag)
			.find((tag) => tag.includes(banner.url));
		expect(picture).toContain('width="536"');
		expect(picture).toContain('height="281"');
		expect(decode(ALT_RE.exec(picture ?? "")?.[1] ?? "")).toBe(banner.alt);
		expect(html.indexOf(banner.url)).toBeLessThan(html.indexOf("minute read"));
	});

	it("is the same mail as before without a banner, or with one on http", async () => {
		const without = await renderIssue(weekly(), trackedLinks("w").links);
		const unsafe = await renderIssue(
			{
				...weekly(),
				banner: {
					alt: "Weekly digest",
					height: 630,
					url: "http://pictures.example.com/weekly-1.jpg",
					width: 1200,
				},
			},
			trackedLinks("w").links
		);
		expect(unsafe.html).toBe(without.html);
		expect(without.html).not.toContain("pictures.example.com");
		expect(without.html).toContain("minute read");
	});

	it("escapes names, quotes and markup from the stored rows", async () => {
		const content = weeklyContentFixture();
		const [first] = content.tools;
		if (first) {
			first.name = `A < B & "C" 'D'`;
			first.blurb = `Says hi <script>alert("x")</script> <img src=x onerror=alert(1)>.`;
		}
		const { html, text } = await renderIssue(
			weekly(content),
			trackedLinks("w").links
		);
		expect(html).not.toContain("<script");
		expect(html).not.toContain("<img src=x");
		expect(html).not.toContain("onerror");
		expect(html).toContain("A &lt; B &amp; &quot;C&quot; &#x27;D&#x27;");
		expect(text).toContain(`A < B & "C" 'D'`);
		expect(text).not.toContain("<script");
	});

	it("leaves out a pick whose address is not https, and pictures on http", async () => {
		const content = weeklyContentFixture();
		const [first, second] = content.tools;
		if (first && second) {
			first.url = "javascript:alert(1)";
			first.name = "Bad link tool";
			second.image = "http://insecure.example.com/a.png";
		}
		if (content.sponsor) {
			content.sponsor.url = "http://sponsor.example.com";
		}
		const { links, order } = trackedLinks("w");
		const { html, text } = await renderIssue(weekly(content), links);
		expect(html).not.toContain("Bad link tool");
		expect(html).not.toContain("javascript:");
		expect(html).not.toContain("insecure.example.com");
		expect(html).not.toContain("Sponsored by");
		expect(text).not.toContain("Bad link tool");
		expect(order.some((url) => !url.startsWith("https://"))).toBe(false);
	});

	it("labels the sponsor and offers the daily on the weekly only", async () => {
		const week = await renderIssue(weekly(), trackedLinks("w").links);
		expect(week.html).toContain("Sponsored by Example Cloud");
		expect(week.html).toContain("Go daily");
		const day = await renderIssue(
			{ ...weekly(), kind: "daily" },
			trackedLinks("d").links
		);
		expect(day.html).not.toContain("Go daily");
		expect(day.text).not.toContain("/pricing");
	});

	it("stays under the size Gmail cuts at for a full weekly", async () => {
		const { html } = await renderIssue(weekly(), trackedLinks("w").links);
		expect(Buffer.byteLength(html, "utf8")).toBeLessThan(HTML_BYTE_LIMIT);
	});

	it("puts every link of the HTML in the text version", async () => {
		const { html, text } = await renderIssue(weekly(), trackedLinks("w").links);
		for (const href of hrefs(html)) {
			expect(text).toContain(href);
		}
	});

	it("has no em dash anywhere", async () => {
		for (const kind of ["weekly", "daily"] as const) {
			const { html, text } = await renderIssue(
				{ ...weekly(), kind },
				trackedLinks("w").links
			);
			expect(html).not.toContain(EM_DASH);
			expect(text).not.toContain(EM_DASH);
		}
	});

	it("throws when a template part fails instead of sending React's stub", async () => {
		await expect(renderWeeklyDigest({} as WeeklyDigestInput)).rejects.toThrow(
			"failed to render"
		);
	});

	it("refuses to render without a working way out", async () => {
		const { links } = trackedLinks("w");
		await expect(
			renderIssue(weekly(), { ...links, unsubscribeUrl: "javascript:x" })
		).rejects.toThrow("unsubscribeUrl");
	});
});
