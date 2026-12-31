import { describe, expect, test } from "bun:test";
import { fakeFetch } from "@/src/testing/fake-fetch";
import {
	entrySecurityText,
	hasSecurityFilters,
	packageVersions,
	parseSecurityFilters,
	securityHref,
	securityPages,
	securityQuery,
} from "./security";
import {
	loadEntrySecurity,
	loadSecuritySitemap,
	securityListJsonLd,
} from "./security-data";

const { answer } = fakeFetch({ serverUrl: "http://api.test" });

describe("the filters in the address", () => {
	test("reads what it knows and drops the rest", () => {
		expect(
			parseSecurityFilters({
				affected: "1",
				ecosystem: ["npm", "pip"],
				page: "3",
				q: "  editor ",
				severity: "awful",
			})
		).toEqual({
			affected: true,
			ecosystem: "npm",
			entry: null,
			page: 3,
			q: "editor",
			severity: null,
		});
	});

	test("a wrong page is the first page, a far one the last", () => {
		expect(parseSecurityFilters({ page: "-2" }).page).toBe(1);
		expect(parseSecurityFilters({ page: "x" }).page).toBe(1);
		expect(parseSecurityFilters({ page: "999" }).page).toBe(999);
		expect(parseSecurityFilters({ page: "99999" }).page).toBe(10_000);
	});

	test("a filtered list and its address say the same", () => {
		const filters = parseSecurityFilters({
			affected: "1",
			ecosystem: "go",
			entry: "tool:acme-editor",
			page: "2",
			q: "a & b",
			severity: "high",
		});
		const params = Object.fromEntries(securityQuery(filters));
		expect(parseSecurityFilters(params)).toEqual(filters);
	});

	test("a changed filter starts again at the first page", () => {
		const filters = parseSecurityFilters({ page: "4", severity: "high" });
		expect(securityHref(filters, { affected: true })).toBe(
			"/security?severity=high&affected=1"
		);
		expect(securityHref(filters, { page: 5 })).toBe(
			"/security?severity=high&page=5"
		);
		expect(securityHref(filters, { severity: null })).toBe("/security");
	});

	test("an entry it cannot read is no filter", () => {
		expect(parseSecurityFilters({ entry: "acme" }).entry).toBeNull();
		expect(securityHref(parseSecurityFilters({ entry: "mcp:acme" }))).toBe(
			"/security?entry=mcp%3Aacme"
		);
	});

	test("the page number is not a filter", () => {
		expect(hasSecurityFilters(parseSecurityFilters({ page: "2" }))).toBe(false);
		expect(hasSecurityFilters(parseSecurityFilters({ q: "x" }))).toBe(true);
	});
});

describe("the list", () => {
	test("has at least one page and as many as the API answers", () => {
		expect(securityPages(0, 20)).toBe(1);
		expect(securityPages(41, 20)).toBe(3);
		expect(securityPages(1020, 20)).toBe(51);
		expect(securityPages(1_000_000, 20)).toBe(10_000);
	});

	test("says which versions are affected and fixed", () => {
		expect(packageVersions({ affected: "< 2.0", fixed: "2.0" })).toBe(
			"< 2.0, fixed in 2.0"
		);
		expect(packageVersions({ affected: "", fixed: "" })).toBe(
			"no fix named yet"
		);
	});

	test("its structured data names the original advisories", () => {
		const url = "https://github.com/advisories/GHSA-aaaa-bbbb-cccc";
		const data = securityListJsonLd([{ title: "A problem", url }], "Security");
		expect(data.numberOfItems).toBe(1);
		expect(data.itemListElement[0]).toMatchObject({
			name: "A problem",
			position: 1,
			url,
		});
	});
});

describe("the line on the page of an entry", () => {
	const advisory = (...fixes: string[]) => ({
		entries: [{ kind: "tool", name: "Acme", slug: "acme" }],
		exploited: false,
		packages: fixes.map((fixed) => ({
			affected: "",
			ecosystem: "npm" as const,
			fixed,
			name: "acme",
		})),
		severity: "high" as const,
	});

	test("says how many, how bad and where the fix is", () => {
		expect(entrySecurityText(1, advisory("2.0"))).toEqual({
			detail: "High, fixed in 2.0",
			title: "1 known security problem",
		});
		expect(
			entrySecurityText(3, { ...advisory("1.9", "2.0"), exploited: true })
		).toEqual({
			detail: "Newest: High, used in real attacks, fixed in newer versions",
			title: "3 known security problems",
		});
	});

	test("does not promise a fix that is not there", () => {
		const detail = (...fixes: string[]) =>
			entrySecurityText(1, advisory(...fixes)).detail;
		expect(detail()).toBe("High, no fix named yet");
		expect(detail("")).toBe("High, no fix named yet");
		expect(detail("", "2.0")).toBe("High, not fixed in every version yet");
	});

	test("is there only for advisories about the entry itself", async () => {
		const list = { items: [advisory("2.0")], limit: 20, page: 1, total: 1 };
		answer(() => Response.json(list));
		expect(await loadEntrySecurity("tool", "acme")).toMatchObject({
			href: "/security?entry=tool%3Aacme",
			title: "1 known security problem",
		});
		// An API that does not know the filter yet answers the whole list.
		expect(await loadEntrySecurity("skill", "acme")).toBeNull();
		answer(() => Response.json({ ...list, items: [], total: 0 }));
		expect(await loadEntrySecurity("tool", "acme")).toBeNull();
		answer(() => new Response("down", { status: 502 }));
		expect(await loadEntrySecurity("tool", "acme")).toBeNull();
	});
});

describe("the sitemap", () => {
	test("has the page once there is an advisory", async () => {
		answer(() => Response.json({ items: [], limit: 20, page: 1, total: 7 }));
		expect(await loadSecuritySitemap()).toEqual([
			{ path: "/security", priority: "0.6" },
		]);
	});

	test("leaves it out while it is empty or the API is down", async () => {
		answer(() => Response.json({ items: [], limit: 20, page: 1, total: 0 }));
		expect(await loadSecuritySitemap()).toEqual([]);
		answer(() => new Response("down", { status: 502 }));
		expect(await loadSecuritySitemap()).toEqual([]);
	});
});
