import { describe, expect, test } from "bun:test";
import { renderBadgeSvg } from "../../components/share/badge-svg";
import { buildBadgeSnippets, escapeMarkdownUrl } from "./badge-snippets";
import {
	badgeImageUrl,
	badgeLinkUrl,
	badgeRef,
	embedFrameUrl,
	embedIframeHtml,
	embedLinkUrl,
	escapeHtml,
	oembedResponse,
	parseBadgeOptions,
	parseListing,
	parseListingUrl,
	slugFromSvgFile,
} from "./embed";
import { EMBED_CONTENT_SECURITY_POLICY, renderEmbedHtml } from "./embed-html";
import {
	FRAME_PROTECTION_HEADERS,
	frameHeadersFor,
	isEmbedPath,
} from "./frame-policy";

const BASE = "https://hub.example";
const HOSTILE = `"><script>alert(1)</script><img src=x onerror=alert(2)>&'`;

describe("badge and embed addresses", () => {
	test("a badge links to the listing with ref=badge-<slug> and utm_source=badge", () => {
		const url = new URL(badgeLinkUrl("tool", "fernwright", BASE));
		expect(url.pathname).toBe("/tools/fernwright");
		expect(url.searchParams.get("ref")).toBe("badge-fernwright");
		expect(url.searchParams.get("utm_source")).toBe("badge");
		expect(url.searchParams.get("utm_medium")).toBe("badge");
		expect(url.searchParams.get("utm_campaign")).toBe("tool");
	});

	test("badge refs keep to the ref characters and length", () => {
		expect(badgeRef("acme.dev")).toBe("badge-acme-dev");
		expect(badgeRef("a".repeat(200))).toHaveLength(64);
	});

	test("badge image addresses leave out the defaults", () => {
		expect(
			badgeImageUrl(
				"mcp",
				"harbor",
				{ theme: "light", size: "regular", count: false },
				BASE
			)
		).toBe("https://hub.example/api/badge/mcp/harbor.svg");
		expect(
			badgeImageUrl(
				"library",
				"kit",
				{ theme: "dark", size: "small", count: true },
				BASE
			)
		).toBe(
			"https://hub.example/api/badge/library/kit.svg?theme=dark&size=small&count=1"
		);
	});

	test("badge options from a query fall back to the defaults", () => {
		expect(
			parseBadgeOptions(new URLSearchParams("theme=dark&count=1"))
		).toEqual({ theme: "dark", size: "regular", count: true });
		expect(
			parseBadgeOptions(
				new URLSearchParams(`theme=${encodeURIComponent(HOSTILE)}&size=huge`)
			)
		).toEqual({ theme: "light", size: "regular", count: false });
	});

	test("embed frames and their links", () => {
		expect(embedFrameUrl("publisher", "acme", "dark", BASE)).toBe(
			"https://hub.example/embed/publisher/acme?theme=dark"
		);
		const link = new URL(embedLinkUrl("skill", "plan", BASE));
		expect(link.pathname).toBe("/skills/plan");
		expect(link.searchParams.get("utm_source")).toBe("embed");
	});

	test("only known kinds and plain slugs are listings", () => {
		expect(parseListing("tool", "fernwright")).toEqual({
			kind: "tool",
			slug: "fernwright",
		});
		expect(parseListing("news", "x")).toBeNull();
		expect(parseListing("tool", "../admin")).toBeNull();
		expect(parseListing("tool", "a b")).toBeNull();
		expect(slugFromSvgFile("fernwright.svg")).toBe("fernwright");
		expect(slugFromSvgFile("fernwright.png")).toBeNull();
	});
});

describe("parseListingUrl (oEmbed)", () => {
	test("reads listing pages of this site, with or without www and query", () => {
		expect(
			parseListingUrl("https://hub.example/tools/fernwright", BASE)
		).toEqual({ kind: "tool", slug: "fernwright" });
		expect(
			parseListingUrl(
				"https://www.hub.example/mcp/harbor?utm_source=x#top",
				BASE
			)
		).toEqual({ kind: "mcp", slug: "harbor" });
		expect(
			parseListingUrl("https://hub.example/publishers/acme/", BASE)
		).toEqual({ kind: "publisher", slug: "acme" });
	});

	test("refuses other hosts, schemes, paths and odd slugs", () => {
		for (const value of [
			"https://evil.example/tools/fernwright",
			"https://hub.example.evil.example/tools/fernwright",
			"javascript:alert(1)//hub.example/tools/x",
			"https://hub.example/tools",
			"https://hub.example/tools/a/b",
			"https://hub.example/admin/x",
			"https://hub.example/tools/%3Cscript%3E",
			"https://hub.example/tools/%E0%A4%A",
			"not a url",
		]) {
			expect(parseListingUrl(value, BASE)).toBeNull();
		}
	});
});

describe("oEmbed answer", () => {
	test("is a rich type with the iframe of the card, width within the card's range", () => {
		const answer = oembedResponse(
			{ kind: "tool", slug: "fernwright" },
			{ name: "Fernwright" },
			{ base: BASE, maxwidth: 320 }
		);
		expect(answer).toMatchObject({
			version: "1.0",
			type: "rich",
			provider_name: "Update Night",
			provider_url: "https://hub.example/",
			title: "Fernwright",
			width: 320,
			height: 168,
		});
		expect(answer.html).toBe(
			'<iframe src="https://hub.example/embed/tool/fernwright" title="Fernwright on Update Night" width="320" height="168" style="border:0;max-width:100%" loading="lazy"></iframe>'
		);
		expect(
			oembedResponse(
				{ kind: "tool", slug: "a" },
				{ name: "A" },
				{ base: BASE, maxwidth: 10 }
			).width
		).toBe(280);
	});

	test("escapes the name in the iframe code", () => {
		const html = embedIframeHtml("https://hub.example/embed/tool/a", HOSTILE);
		expect(html).not.toContain("<script>");
		expect(html).toContain("&quot;&gt;&lt;script&gt;");
		expect(html.match(/<iframe/g)).toHaveLength(1);
	});
});

describe("badge snippets", () => {
	const pageUrl = badgeLinkUrl("tool", "fernwright", BASE);
	const badgeUrl = badgeImageUrl(
		"tool",
		"fernwright",
		{ theme: "light", size: "regular", count: false },
		BASE
	);

	test("HTML links to the listing with the badge image, sized, name escaped", () => {
		const { html } = buildBadgeSnippets({
			name: HOSTILE,
			pageUrl,
			badgeUrl,
			size: "regular",
		});
		expect(html.startsWith(`<a href="${escapeHtml(pageUrl)}"`)).toBe(true);
		expect(html).toContain('width="220" height="48"');
		expect(html).toContain("&amp;utm_medium=badge");
		expect(html).not.toContain("<script>");
		expect(html.match(/<a /g)).toHaveLength(1);
		expect(html.match(/<img /g)).toHaveLength(1);
	});

	test("Markdown escapes the alt and keeps the link and image addresses whole", () => {
		const { markdown } = buildBadgeSnippets({
			name: "A [b](c)\nd",
			pageUrl,
			badgeUrl,
			size: "small",
		});
		expect(markdown).toBe(
			`[![A \\[b\\]\\(c\\) d on Update Night](${badgeUrl})](${pageUrl})`
		);
		expect(escapeMarkdownUrl("https://a.example/x (y)<z>")).toBe(
			"https://a.example/x%20%28y%29%3Cz%3E"
		);
	});
});

describe("badge SVG", () => {
	test("holds no text from the caller: label letters only, count formatted", () => {
		const svg = renderBadgeSvg({
			theme: "dark",
			size: "regular",
			count: 1284,
			label: HOSTILE,
		});
		expect(svg.startsWith("<svg ")).toBe(true);
		expect(svg).not.toContain("<script");
		expect(svg).not.toContain("onerror");
		expect(svg).not.toContain("alert");
		expect(svg.match(/<svg /g)).toHaveLength(1);
		expect(svg).toContain("<title>Featured on Update Night</title>");
	});

	test("a count that is no whole number of zero or more shows the moon", () => {
		const moon = renderBadgeSvg({ size: "small" });
		expect(renderBadgeSvg({ size: "small", count: Number.NaN })).toBe(moon);
		expect(renderBadgeSvg({ size: "small", count: -3 })).toBe(moon);
		expect(renderBadgeSvg({ size: "small", count: 5 })).not.toBe(moon);
	});
});

describe("embed card document", () => {
	test("escapes every value and has no script", () => {
		const html = renderEmbedHtml(
			{
				name: HOSTILE,
				tagline: HOSTILE,
				kindLabel: "Tool",
				href: `https://hub.example/tools/x?a=1&b="2"`,
				logo: `https://cdn.example/l.png?"onerror="alert(3)`,
			},
			"dark"
		);
		expect(html).not.toContain("<script");
		expect(html).not.toContain('onerror="');
		expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
		expect(html).toContain(
			'href="https://hub.example/tools/x?a=1&amp;b=&quot;2&quot;"'
		);
		expect(html).toContain('target="_blank" rel="noopener"');
		expect(html).toContain('class="c d"');
	});

	test("without a logo it shows the monogram of the name", () => {
		const html = renderEmbedHtml({
			name: "fernwright",
			kindLabel: "Tool",
			href: "https://hub.example/tools/fernwright",
		});
		expect(html).toContain('class="m"');
		expect(html).toContain(">F</span>");
		expect(html).not.toContain("<img");
	});

	test("its policy allows any framer and nothing else to load but images and inline style", () => {
		expect(EMBED_CONTENT_SECURITY_POLICY).toContain("frame-ancestors *");
		expect(EMBED_CONTENT_SECURITY_POLICY).toContain("default-src 'none'");
		expect(EMBED_CONTENT_SECURITY_POLICY).not.toContain("script-src");
	});
});

describe("frame protection", () => {
	test("every route but /embed/ gets frame-ancestors 'self' and SAMEORIGIN", () => {
		for (const path of [
			"/",
			"/tools/fernwright",
			"/account/referrals",
			"/embed",
			"/embedded/x",
			"/api/oembed",
			"/api/badge/tool/x.svg",
			"/EMBED/tool/x",
			"/og/tool/x",
		]) {
			expect(frameHeadersFor(path)).toEqual({ ...FRAME_PROTECTION_HEADERS });
		}
	});

	test("embed cards send no frame protection from the proxy", () => {
		expect(isEmbedPath("/embed/tool/fernwright")).toBe(true);
		expect(frameHeadersFor("/embed/publisher/acme")).toEqual({});
	});
});
