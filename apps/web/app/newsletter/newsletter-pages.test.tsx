import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { NEWSLETTER_PUBLIC_ENV } from "@updatenight/config/newsletter";
import type { ReactElement } from "react";
import { NOT_FOUND_METADATA } from "@/src/lib/site";

/**
 * The newsletter pages and the sitemap with the public newsletter switch
 * off and on. Off, every page but unsubscribe is a 404 with the metadata of
 * a missing page, and the sitemap names no newsletter path. The data the
 * pages read is a stand-in: these tests are about the switch, and the API
 * is not asked for anything while it is off.
 */

const ISSUE = {
	kind: "weekly",
	locked: false,
	preheader: "",
	sentAt: null,
	slug: "weekly-2026-12-05",
	subject: "The week in tools",
};
const fetched: string[] = [];

mock.module("@/src/components/newsletter/issue-data", () => ({
	fetchArchivePage: () => {
		fetched.push("archive");
		return Promise.resolve({ issues: [], nextBefore: null });
	},
	fetchDailyAvailable: () => Promise.resolve(false),
	fetchIssue: (slug: string) => {
		fetched.push(`issue ${slug}`);
		return Promise.resolve(slug === ISSUE.slug ? ISSUE : null);
	},
}));
mock.module("@/src/lib/auth-server", () => ({
	getServerSession: () => Promise.resolve(null),
}));
mock.module("@/src/components/newsletter/sitemap-paths", () => ({
	loadNewsletterSitemap: () => {
		fetched.push("sitemap");
		return Promise.resolve([{ path: "/newsletter", priority: "0.7" }]);
	},
}));

const archive = await import("./page");
const issue = await import("./[slug]/page");
const confirm = await import("./confirm/page");
const preferences = await import("./preferences/page");
const unsubscribe = await import("./unsubscribe/page");
const sitemap = (await import("../sitemap")).default;

const original = process.env[NEWSLETTER_PUBLIC_ENV];

function setSwitch(on: boolean): void {
	if (on) {
		process.env[NEWSLETTER_PUBLIC_ENV] = "true";
	} else {
		delete process.env[NEWSLETTER_PUBLIC_ENV];
	}
}

beforeEach(() => {
	fetched.length = 0;
	setSwitch(false);
});
afterAll(() => {
	if (original === undefined) {
		delete process.env[NEWSLETTER_PUBLIC_ENV];
	} else {
		process.env[NEWSLETTER_PUBLIC_ENV] = original;
	}
});

const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";

/** The digest of what a page threw, or null when it rendered. */
async function thrown(render: () => unknown): Promise<string | null> {
	try {
		await render();
		return null;
	} catch (error) {
		return (error as { digest?: string }).digest ?? String(error);
	}
}

const searchParams = () => Promise.resolve({});
const params = () => Promise.resolve({ slug: ISSUE.slug });

/** Each page that is a 404 while the newsletter is not public. */
const GATED_PAGES: { name: string; render: () => unknown }[] = [
	{
		name: "/newsletter",
		render: () => archive.default({ searchParams: searchParams() }),
	},
	{
		name: "/newsletter/<slug>",
		render: () => issue.default({ params: params() }),
	},
	{ name: "/newsletter/confirm", render: () => confirm.default() },
	{ name: "/newsletter/preferences", render: () => preferences.default() },
];

const GATED_METADATA: { name: string; read: () => Promise<unknown> }[] = [
	{
		name: "/newsletter",
		read: () => archive.generateMetadata({ searchParams: searchParams() }),
	},
	{
		name: "/newsletter/<slug>",
		read: () => issue.generateMetadata({ params: params() }),
	},
	{ name: "/newsletter/confirm", read: () => confirm.generateMetadata() },
	{
		name: "/newsletter/preferences",
		read: () => preferences.generateMetadata(),
	},
];

describe("while the newsletter is not public", () => {
	for (const page of GATED_PAGES) {
		test(`${page.name} is a 404 and reads nothing`, async () => {
			expect(await thrown(page.render)).toBe(NOT_FOUND);
			expect(fetched).toEqual([]);
		});
	}

	for (const page of GATED_METADATA) {
		test(`${page.name} has the metadata of a missing page`, async () => {
			expect(await page.read()).toEqual(NOT_FOUND_METADATA);
		});
	}

	test("the unsubscribe page is served, without the ways back", () => {
		const page = unsubscribe.default() as ReactElement<{
			children: ReactElement<{ wayBack: boolean }>;
		}>;
		expect(page.props.children.props.wayBack).toBe(false);
	});

	test("the sitemap names no newsletter path", async () => {
		const items = await sitemap({ id: Promise.resolve("static") });
		expect(JSON.stringify(items)).not.toContain("newsletter");
		expect(items.length).toBeGreaterThan(0);
		expect(fetched).toEqual([]);
	});
});

describe("once the newsletter is public", () => {
	test("every newsletter page renders", async () => {
		setSwitch(true);
		for (const page of GATED_PAGES) {
			expect(await thrown(page.render)).toBeNull();
		}
		expect(fetched).toEqual(["archive", `issue ${ISSUE.slug}`]);
	});

	test("every newsletter page has its own metadata", async () => {
		setSwitch(true);
		for (const page of GATED_METADATA) {
			const metadata = (await page.read()) as { title?: unknown };
			expect(metadata).not.toEqual(NOT_FOUND_METADATA);
			expect(metadata.title).toBeTruthy();
		}
	});

	test("the unsubscribe page shows the ways back", () => {
		setSwitch(true);
		const page = unsubscribe.default() as ReactElement<{
			children: ReactElement<{ wayBack: boolean }>;
		}>;
		expect(page.props.children.props.wayBack).toBe(true);
	});

	test("the sitemap lists the newsletter", async () => {
		setSwitch(true);
		const items = await sitemap({ id: Promise.resolve("static") });
		expect(JSON.stringify(items)).toContain("/newsletter");
		expect(fetched).toEqual(["sitemap"]);
	});
});
