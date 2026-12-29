import { describe, expect, test } from "bun:test";
import { fakeFetch } from "@/src/testing/fake-fetch";
import {
	hasSecurityFilters,
	packageVersions,
	parseSecurityFilters,
	securityHref,
	securityPages,
	securityQuery,
} from "./security";
import { loadSecuritySitemap, securityListJsonLd } from "./security-data";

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
			page: 3,
			q: "editor",
			severity: null,
		});
	});

	test("a wrong page is the first page, a far one the last", () => {
		expect(parseSecurityFilters({ page: "-2" }).page).toBe(1);
		expect(parseSecurityFilters({ page: "x" }).page).toBe(1);
		expect(parseSecurityFilters({ page: "999" }).page).toBe(50);
	});

	test("a filtered list and its address say the same", () => {
		const filters = parseSecurityFilters({
			affected: "1",
			ecosystem: "go",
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

	test("the page number is not a filter", () => {
		expect(hasSecurityFilters(parseSecurityFilters({ page: "2" }))).toBe(false);
		expect(hasSecurityFilters(parseSecurityFilters({ q: "x" }))).toBe(true);
	});
});

describe("the list", () => {
	test("has at least one page and at most 50", () => {
		expect(securityPages(0, 20)).toBe(1);
		expect(securityPages(41, 20)).toBe(3);
		expect(securityPages(100_000, 20)).toBe(50);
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
