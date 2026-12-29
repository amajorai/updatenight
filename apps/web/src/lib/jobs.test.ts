import { describe, expect, test } from "bun:test";
import {
	applyHref,
	hasJobFilters,
	jobPages,
	jobPath,
	jobPlace,
	jobsHref,
	jobsQuery,
	type PostingTeam,
	parseJobFilters,
	postJobTarget,
} from "./jobs";

const team = (change: Partial<PostingTeam>): PostingTeam => ({
	canPost: false,
	id: "1",
	name: "Acme",
	role: "member",
	slug: "acme",
	verified: false,
	...change,
});

describe("the filters in the address", () => {
	test("reads what it knows and drops the rest", () => {
		const filters = parseJobFilters({
			page: "3",
			q: "  editor  ",
			remote: "remote",
			role: "astronaut",
			stack: ["React", "Vue"],
		});
		expect(filters).toEqual({
			location: "",
			page: 3,
			q: "editor",
			remote: "remote",
			role: null,
			stack: "React",
		});
	});

	test("a wrong page is the first page, a far one the last", () => {
		expect(parseJobFilters({ page: "-2" }).page).toBe(1);
		expect(parseJobFilters({ page: "x" }).page).toBe(1);
		expect(parseJobFilters({ page: "999" }).page).toBe(50);
	});

	test("a filtered list and its address say the same", () => {
		const href = jobsHref(parseJobFilters({}), {
			page: 2,
			q: "c++ & go",
			role: "data",
		});
		const params = Object.fromEntries(
			new URL(href, "https://x.test").searchParams
		);
		expect(parseJobFilters(params)).toEqual({
			location: "",
			page: 2,
			q: "c++ & go",
			remote: null,
			role: "data",
			stack: "",
		});
	});

	test("a changed filter starts again at the first page", () => {
		const filters = parseJobFilters({ page: "4", role: "design" });
		expect(jobsHref(filters, { remote: "hybrid" })).toBe(
			"/jobs?role=design&remote=hybrid"
		);
		expect(jobsHref(filters, { role: null })).toBe("/jobs");
		expect(jobsQuery(filters).get("page")).toBe("4");
	});

	test("the page number is not a filter", () => {
		expect(hasJobFilters(parseJobFilters({ page: "2" }))).toBe(false);
		expect(hasJobFilters(parseJobFilters({ stack: "go" }))).toBe(true);
	});
});

describe("one job", () => {
	test("its address and its place", () => {
		expect(jobPath("editor-1a2b3c")).toBe("/jobs/editor-1a2b3c");
		expect(jobPlace({ location: "Berlin", remote: "hybrid" })).toBe(
			"Hybrid · Berlin"
		);
		expect(jobPlace({ location: "", remote: "remote" })).toBe("Remote");
	});

	test("applies at the link first, else by mail", () => {
		const title = "Editor & more";
		expect(
			applyHref({
				applyEmail: "jobs@acme.test",
				applyUrl: "https://acme.test/apply",
				title,
			})
		).toBe("https://acme.test/apply");
		expect(applyHref({ applyEmail: "jobs@acme.test", title })).toBe(
			"mailto:jobs@acme.test?subject=Editor%20%26%20more"
		);
		expect(applyHref({ title })).toBeNull();
	});

	test("never links to anything but the web or a mail address", () => {
		expect(
			applyHref({ applyUrl: "javascript:alert(1)", title: "x" })
		).toBeNull();
		expect(applyHref({ applyEmail: "a@b.test?bcc=c@d.test", title: "x" })).toBe(
			"mailto:a@b.test%3Fbcc%3Dc@d.test?subject=x"
		);
	});
});

describe("the pages", () => {
	test("one at least, 50 at most", () => {
		expect(jobPages(0, 20)).toBe(1);
		expect(jobPages(21, 20)).toBe(2);
		expect(jobPages(100_000, 20)).toBe(50);
	});
});

describe("where to post a job", () => {
	test("the team that may post comes first", () => {
		expect(
			postJobTarget([
				team({ role: "owner" }),
				team({ canPost: true, role: "admin", slug: "ready", verified: true }),
			])
		).toEqual({ href: "/org/ready?tab=jobs", step: "post" });
	});

	test("then the domains of a team the viewer runs", () => {
		expect(postJobTarget([team({ role: "owner" })])).toEqual({
			href: "/org/acme?tab=domains",
			step: "verify",
		});
	});

	test("else the list of teams", () => {
		expect(postJobTarget([team({ verified: true })]).step).toBe("team");
		expect(postJobTarget([]).href).toBe("/settings/organizations");
	});
});
