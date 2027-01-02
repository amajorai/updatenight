import { beforeEach, describe, expect, test } from "bun:test";
import { COMMUNITY_NAV, FOOTER_COLUMNS } from "@/src/lib/nav";
import { fakeFetch } from "@/src/testing/fake-fetch";
import {
	COMMUNITY_MIN_ENTRIES,
	communityCountsOf,
	eventHasContent,
	isSectionOpen,
	openCommunityPaths,
	projectHasContent,
	stackHasContent,
	visibleColumns,
	visibleNav,
} from "./community-sections";
import {
	loadCommunityCounts,
	loadOpenCommunityPaths,
	resetCommunityCounts,
	sectionRobots,
} from "./community-sections-data";
import { NO_INDEX } from "./site";

const { answer, calls } = fakeFetch({ serverUrl: "http://api.test" });

const counts = (
	events: number,
	projects: number,
	stacks: number,
	talent: number,
	jobs = 0
) => ({
	events,
	jobs,
	projects,
	stacks,
	talent,
});

const LONG =
	"A small tool that turns a folder of notes into a searchable site.";

describe("the threshold", () => {
	test("a section opens at 3 real entries", () => {
		expect(COMMUNITY_MIN_ENTRIES).toBe(3);
		expect(isSectionOpen(counts(2, 3, 0, 0), "events")).toBe(false);
		expect(isSectionOpen(counts(2, 3, 0, 0), "projects")).toBe(true);
		expect(isSectionOpen(null, "stacks")).toBe(false);
	});

	test("the open list pages follow the counts", () => {
		expect(openCommunityPaths(counts(0, 0, 27, 2))).toEqual(["/stacks"]);
		expect(openCommunityPaths(counts(3, 4, 27, 5))).toEqual([
			"/stacks",
			"/projects",
			"/talent",
			"/events",
		]);
		expect(openCommunityPaths(counts(0, 0, 0, 0, 3))).toEqual(["/jobs"]);
		expect(openCommunityPaths(null)).toEqual([]);
	});

	test("reads only a whole answer of the API", () => {
		expect(communityCountsOf({ counts: counts(1, 2, 3, 4) })).toEqual(
			counts(1, 2, 3, 4)
		);
		expect(communityCountsOf({ counts: { stacks: 3 } })).toBeNull();
		expect(communityCountsOf({ error: "down" })).toBeNull();
		expect(communityCountsOf(null)).toBeNull();
	});
});

describe("the nav", () => {
	const hrefs = (items: readonly { href: string }[]) =>
		items.map((item) => item.href);

	test("hides closed sections and keeps Launches and Stacks, where a person starts", () => {
		expect(hrefs(visibleNav(COMMUNITY_NAV, []))).toEqual([
			"/launches",
			"/stacks",
		]);
		expect(hrefs(visibleNav(COMMUNITY_NAV, ["/stacks", "/events"]))).toEqual([
			"/launches",
			"/stacks",
			"/events",
		]);
		expect(
			hrefs(
				visibleNav(COMMUNITY_NAV, [
					"/stacks",
					"/projects",
					"/talent",
					"/events",
					"/jobs",
				])
			)
		).toEqual(hrefs(COMMUNITY_NAV));
	});

	test("leaves the other links alone", () => {
		const items = [
			{ href: "/directory" },
			{ href: "/talent" },
			{ href: "/news" },
		];
		expect(hrefs(visibleNav(items, []))).toEqual(["/directory", "/news"]);
	});

	test("the footer drops closed sections and keeps every other link", () => {
		const closed = ["/projects", "/talent", "/events", "/jobs", "/security"];
		const shown = visibleColumns(FOOTER_COLUMNS, []);
		const all = FOOTER_COLUMNS.flatMap((column) => hrefs(column.items));
		const kept = shown.flatMap((column) => hrefs(column.items));
		for (const path of closed) {
			expect(kept).not.toContain(path);
		}
		expect(kept).toEqual(all.filter((href) => !closed.includes(href)));
		expect(shown.every((column) => column.items.length > 0)).toBe(true);
	});
});

describe("detail pages", () => {
	test("a stack has content when known, or listed with 3 or more tools", () => {
		expect(stackHasContent({ items: [1], known: { name: "x" } })).toBe(true);
		expect(stackHasContent({ items: [], known: { name: "x" } })).toBe(false);
		expect(stackHasContent({ items: [1, 2, 3], listed: true })).toBe(true);
		expect(stackHasContent({ items: [1, 2], listed: true })).toBe(false);
		expect(stackHasContent({ items: [1, 2, 3], listed: false })).toBe(false);
	});

	test("projects and events need a real description", () => {
		expect(projectHasContent({ description: LONG })).toBe(true);
		expect(projectHasContent({ description: "test" })).toBe(false);
		expect(eventHasContent({ description: LONG, status: "published" })).toBe(
			true
		);
		expect(eventHasContent({ description: LONG, status: "cancelled" })).toBe(
			false
		);
		expect(eventHasContent({ description: "  ", status: "published" })).toBe(
			false
		);
	});
});

describe("loading the counts", () => {
	beforeEach(resetCommunityCounts);

	test("asks the API once and keeps the answer", async () => {
		answer(() => Response.json({ counts: counts(0, 5, 27, 1) }));
		expect(await loadOpenCommunityPaths()).toEqual(["/stacks", "/projects"]);
		expect(await loadOpenCommunityPaths()).toEqual(["/stacks", "/projects"]);
		expect(
			calls.filter((call) => call.url.endsWith("/api/community/sections"))
		).toHaveLength(1);
		expect(await sectionRobots("projects")).toBeUndefined();
		expect(await sectionRobots("talent")).toEqual(NO_INDEX);
	});

	test("closes every section when the API cannot answer", async () => {
		answer(() => new Response("down", { status: 502 }));
		expect(await loadCommunityCounts()).toBeNull();
		expect(await loadOpenCommunityPaths()).toEqual([]);
		expect(await sectionRobots("stacks")).toEqual(NO_INDEX);
	});
});
