import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ADS_ENABLED } from "@/src/lib/ads-flag";
import { HomeRail } from "./home-rail";
import { SponsorCard } from "./home-rail-widgets";

const EMPTY = {
	events: [],
	outlets: [],
	profiles: [],
	projects: [],
	sponsor: null,
	starred: [],
	tools: [],
	topics: [],
};

describe("home rail", () => {
	test("with no data it shows only the offer to advertise, while the plans are on", () => {
		const html = renderToStaticMarkup(<HomeRail {...EMPTY} />);
		expect(html.includes("Advertise on Update Night")).toBe(ADS_ENABLED);
		expect(html.includes('href="/advertise"')).toBe(ADS_ENABLED);
		expect(html).not.toContain("Tools");
		expect(html).not.toContain("Top news sources");
		expect(html).not.toContain("Most starred");
		expect(html).not.toContain("This week in news");
	});

	test("a tool shows its logo, and one without a logo its initial", () => {
		const html = renderToStaticMarkup(
			<HomeRail
				{...EMPTY}
				tools={[
					{
						brand: { logo: "https://opendisplay.app/icon.png" },
						name: "OpenDisplay",
						slug: "opendisplay",
						tagline: "A second monitor",
					},
					{ name: "moat", slug: "moat", tagline: "No logo" },
				]}
			/>
		);
		expect(html).toContain('src="https://opendisplay.app/icon.png"');
		expect(html).toContain('href="/tools/moat"');
		expect(html).toContain(">M</span>");
	});

	test("a booked sponsor replaces the offer and links out as sponsored", () => {
		const html = renderToStaticMarkup(
			<HomeRail
				{...EMPTY}
				sponsor={{ cta: "Try Acme", href: "https://acme.dev/", name: "Acme" }}
			/>
		);
		expect(html).not.toContain("Advertise on Update Night");
		expect(html).toContain('href="https://acme.dev/"');
		expect(html).toContain('rel="sponsored noopener noreferrer"');
		// The paid card links to the plans only while they are on.
		expect(html.includes('href="/advertise"')).toBe(ADS_ENABLED);
	});

	test("with the plans off and no paid sponsor, the place is not drawn", () => {
		expect(
			renderToStaticMarkup(<SponsorCard adsEnabled={false} sponsor={null} />)
		).toBe("");
	});

	test("with the plans off, a paid sponsor shows without a link to the plans", () => {
		const html = renderToStaticMarkup(
			<SponsorCard
				adsEnabled={false}
				sponsor={{ cta: "Try Acme", href: "https://acme.dev/", name: "Acme" }}
			/>
		);
		expect(html).toContain("Sponsor");
		expect(html).toContain('href="https://acme.dev/"');
		expect(html).not.toContain("/advertise");
		expect(html).not.toContain("Advertise");
	});

	test("with the plans on, the empty place offers itself", () => {
		const html = renderToStaticMarkup(
			<SponsorCard adsEnabled sponsor={null} />
		);
		expect(html).toContain("Advertise on Update Night");
		expect(html).toContain('href="/advertise"');
	});

	test("with the plans on, a paid sponsor links to the plans too", () => {
		const html = renderToStaticMarkup(
			<SponsorCard
				adsEnabled
				sponsor={{ cta: "Try Acme", href: "https://acme.dev/", name: "Acme" }}
			/>
		);
		expect(html).toContain('href="/advertise"');
		expect(html).toContain('href="https://acme.dev/"');
	});

	test("the news and directory blocks link to their pages", () => {
		const html = renderToStaticMarkup(
			<HomeRail
				{...EMPTY}
				outlets={[{ name: "OpenAI", newsCount: 125, slug: "openai" }]}
				starred={[
					{
						github: { stars: 549_779 },
						kind: "tool",
						name: "Awesome",
						repoUrl: "https://github.com/sindresorhus/awesome",
						slug: "awesome",
						tagline: "Lists",
					},
				]}
				topics={[{ count: 72, name: "launch" }]}
			/>
		);
		expect(html).toContain('href="/publishers/openai"');
		expect(html).toContain("125 stories");
		expect(html).toContain('href="/tools/awesome"');
		expect(html).toContain("550K");
		expect(html).toContain('href="/news?category=launch"');
		expect(html).toContain("Launches");
	});
});
