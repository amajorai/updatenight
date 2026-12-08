import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { NEWSLETTER_PUBLIC_ENV } from "@updatenight/config/newsletter";
import { renderToStaticMarkup } from "react-dom/server";
import { HomeRail } from "@/src/components/community/home-rail";
import Footer from "@/src/components/footer";
import { HomeSpotlight } from "@/src/components/home/home-spotlight";
import { footerColumns, NEWSLETTER_NAV } from "@/src/lib/nav";

/**
 * Every signup surface outside the newsletter pages, with the public
 * newsletter switch off and on. Off, none of them shows a field, a
 * subscribe button or a link to the newsletter.
 */

const original = process.env[NEWSLETTER_PUBLIC_ENV];

function setSwitch(on: boolean): void {
	if (on) {
		process.env[NEWSLETTER_PUBLIC_ENV] = "true";
	} else {
		delete process.env[NEWSLETTER_PUBLIC_ENV];
	}
}

beforeEach(() => setSwitch(false));
afterAll(() => {
	if (original === undefined) {
		delete process.env[NEWSLETTER_PUBLIC_ENV];
	} else {
		process.env[NEWSLETTER_PUBLIC_ENV] = original;
	}
});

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
		<HomeRail events={[]} profiles={[]} projects={[]} tools={tools} />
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
		setSwitch(true);
		const markup = renderToStaticMarkup(<Footer />);
		expect(markup).toContain('type="email"');
		expect(markup).toContain("The weekly digest");
		expect(markup).toContain('href="/newsletter"');
	});

	test("its link lists drop only the Newsletter link while off", () => {
		const on = footerColumns({ newsletter: true });
		const off = footerColumns({ newsletter: false });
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

	test("renders nothing at all while off and there is nothing to list", () => {
		expect(rail([])).toBe("");
	});

	test("opens with the digest signup while it is on", () => {
		setSwitch(true);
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
