import { afterEach, beforeEach, expect, setSystemTime, test } from "bun:test";
import { visibleColumns } from "@/src/lib/community-sections";
import { resetCommunityCounts } from "@/src/lib/community-sections-data";
import { FOOTER_COLUMNS } from "@/src/lib/nav";
import { fakeFetch } from "@/src/testing/fake-fetch";
import { loadOpenNavPaths, resetSecurityOpen } from "./open-nav-data";

const { answer, calls } = fakeFetch({ serverUrl: "http://api.test" });
const COUNTS = { events: 0, jobs: 0, projects: 3, stacks: 9, talent: 0 };
const LATER_MS = 61_000;

/** An API with this many advisories; null is one that fails. */
function api(total: number | null) {
	answer((url) => {
		if (url.endsWith("/api/community/sections")) {
			return Response.json({ counts: COUNTS });
		}
		return total === null
			? new Response("down", { status: 502 })
			: Response.json({ items: [], limit: 20, page: 1, total });
	});
}

const footerLinks = async () => {
	const open = await loadOpenNavPaths();
	return visibleColumns(FOOTER_COLUMNS, open).flatMap(({ items }) =>
		items.map(({ href }) => href)
	);
};

beforeEach(() => {
	resetCommunityCounts();
	resetSecurityOpen();
});
afterEach(() => {
	setSystemTime();
});

test("the footer leaves the security page out while it is empty", async () => {
	api(0);
	const links = await footerLinks();
	expect(links).not.toContain("/security");
	expect(links).toContain("/deals");
	expect(links).toContain("/projects");
});

test("the link is there with the first advisory", async () => {
	api(1);
	expect(await footerLinks()).toContain("/security");
});

test("the answer is kept for a minute, then asked again", async () => {
	api(0);
	await loadOpenNavPaths();
	await loadOpenNavPaths();
	expect(
		calls.filter(({ url }) => url.endsWith("/api/security-advisories"))
	).toHaveLength(1);
	api(1);
	expect(await footerLinks()).not.toContain("/security");
	setSystemTime(new Date(Date.now() + LATER_MS));
	expect(await footerLinks()).toContain("/security");
});

test("the link stays when the API fails later, and is not there when it never answered", async () => {
	api(null);
	expect(await footerLinks()).not.toContain("/security");
	setSystemTime(new Date(Date.now() + LATER_MS));
	api(4);
	expect(await footerLinks()).toContain("/security");
	setSystemTime(new Date(Date.now() + LATER_MS));
	api(null);
	expect(await footerLinks()).toContain("/security");
});
