import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { HomeRail } from "@/src/components/community/home-rail";
import Footer from "@/src/components/footer";
import { HomeSpotlight } from "@/src/components/home/home-spotlight";
import { DigestBlock } from "@/src/components/newsletter/digest-block";
import { NEWSLETTER_NAV, siteFooterColumns } from "@/src/lib/nav";
import {
	keepNewsletterSwitch,
	turnNewsletterSwitch,
} from "@/src/lib/newsletter-public.fixtures";

/**
 * Every signup surface outside the newsletter pages, with the public
 * newsletter switch off and on. Off, none of them shows a field, a
 * subscribe button or a link to the newsletter.
 */

afterAll(keepNewsletterSwitch());
beforeEach(() => turnNewsletterSwitch(false));

/** True when the markup holds any piece of a newsletter surface. */
function hasNewsletter(markup: string): boolean {
	return (
		markup.includes('type="email"') ||
		markup.includes("/newsletter") ||
		markup.includes("digest")
	);
}

const TOOL = { name: "Tool A", slug: "tool-a", tagline: "Does a thing" };

function rail(tools: (typeof TOOL)[]): string {
	return renderToStaticMarkup(
		<HomeRail
			events={[]}
			outlets={[]}
			profiles={[]}
			projects={[]}
			sponsor={null}
			starred={[]}
			tools={tools}
			topics={[]}
		/>
	);
}

function spotlight(digest: boolean): string {
	return renderToStaticMarkup(
		<HomeSpotlight digest={digest} items={[]} subtitle="Tools." total={3} />
	);
}

describe("the footer", () => {
	test("has no signup and no Newsletter link while the switch is off", () => {
		const markup = renderToStaticMarkup(<Footer />);
		expect(hasNewsletter(markup)).toBe(false);
		expect(markup).toContain('href="/pricing"');
	});

	test("has the signup and the Newsletter link while it is on", () => {
		turnNewsletterSwitch(true);
		const markup = renderToStaticMarkup(<Footer />);
		expect(markup).toContain('type="email"');
		expect(markup).toContain("The weekly digest");
		expect(markup).toContain('href="/newsletter"');
	});

	test("its signup makes way on a page with a signup of its own", () => {
		turnNewsletterSwitch(true);
		expect(renderToStaticMarkup(<Footer />)).toContain(
			"[body:has([data-digest-block])_&amp;]:hidden"
		);
		const block = renderToStaticMarkup(
			<DigestBlock source="news-story" title="Get stories by email" />
		);
		expect(block).toContain("data-digest-block");
		expect(block).toContain('type="email"');
	});

	test("its link lists drop only the Newsletter link while off", () => {
		const on = siteFooterColumns({ newsletter: true });
		const off = siteFooterColumns({ newsletter: false });
		const hrefs = (columns: typeof on) =>
			columns.flatMap((column) => column.items.map((item) => item.href));
		expect(hrefs(on)).toContain(NEWSLETTER_NAV.href);
		expect(hrefs(off)).not.toContain(NEWSLETTER_NAV.href);
		expect(hrefs(off)).toEqual(
			hrefs(on).filter((href) => href !== NEWSLETTER_NAV.href)
		);
	});
});

describe("the home rail", () => {
	test("has no digest section while the switch is off", () => {
		const markup = rail([TOOL]);
		expect(hasNewsletter(markup)).toBe(false);
		expect(markup).toContain("Tool A");
	});

	test("has no digest section while off and there is nothing to list", () => {
		expect(hasNewsletter(rail([]))).toBe(false);
	});

	test("opens with the digest signup while it is on", () => {
		turnNewsletterSwitch(true);
		const markup = rail([]);
		expect(markup).toContain('type="email"');
		expect(markup).toContain('href="/newsletter"');
	});
});

describe("the directory spotlight", () => {
	test("has no signup and no digest line while the switch is off", () => {
		const markup = spotlight(false);
		expect(markup).not.toContain('type="email"');
		expect(markup).not.toContain("One short email a week");
		expect(markup).toContain("Tools.");
	});

	test("has the signup while it is on", () => {
		const markup = spotlight(true);
		expect(markup).toContain('type="email"');
		expect(markup).toContain("One short email a week");
	});
});
