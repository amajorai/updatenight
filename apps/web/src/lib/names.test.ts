import { describe, expect, test } from "bun:test";
import { menuSections } from "@/src/components/user-menu";
import { nameOf, PLACE_NAMES, PUBLISHER_SETTINGS_NAME } from "./names";
import {
	COMMUNITY_NAV,
	DEALS_NAV,
	FOOTER_COLUMNS,
	LEADERBOARD_NAV,
	PRIMARY_NAV,
	PUBLISHERS_NAV,
} from "./nav";

function menuRows() {
	return (["avatar", "chip", "tab"] as const).flatMap((variant) =>
		[false, true].flatMap((isAdmin) =>
			menuSections(isAdmin, variant, true).flat()
		)
	);
}

function hrefOf(row: object): string | undefined {
	return "href" in row ? String(row.href) : undefined;
}

describe("one name for each place", () => {
	test("every account menu row to a named place says its name", () => {
		// "Get Pro" is a call to buy, not the name of the pricing page.
		const rows = menuRows().filter(
			(row) =>
				!("strong" in row && row.strong) &&
				nameOf(hrefOf(row) ?? "") !== undefined
		);
		expect(rows.length).toBeGreaterThan(10);
		for (const row of rows) {
			expect(row.label).toBe(nameOf(hrefOf(row) ?? "") as string);
		}
	});

	test("the rail, the Browse sheet and the footer use the same names", () => {
		const links = [
			...PRIMARY_NAV,
			PUBLISHERS_NAV,
			DEALS_NAV,
			...COMMUNITY_NAV,
			LEADERBOARD_NAV,
			...FOOTER_COLUMNS.flatMap((column) => column.items),
		];
		const named = links.filter((link) => nameOf(link.href) !== undefined);
		expect(named.length).toBeGreaterThan(10);
		for (const link of named) {
			expect(link.label).toBe(nameOf(link.href) as string);
		}
	});

	test("the menu has no second word for a page", () => {
		const labels = menuRows().map((row) => row.label);
		for (const old of ["Settings", "Builder portfolio", "Publishers"]) {
			expect(labels).not.toContain(old);
		}
		expect(labels).toContain(PLACE_NAMES["/account"]);
		expect(labels).toContain(PLACE_NAMES["/settings/organizations"]);
	});

	test("your publishers and the public list are told apart", () => {
		expect(PLACE_NAMES["/publishers"]).toBe("Publishers");
		expect(PLACE_NAMES["/settings/organizations"]).toBe("Your publishers");
		expect(PUBLISHER_SETTINGS_NAME).not.toContain("Organization");
	});

	test("no two places share a name", () => {
		const names = Object.values(PLACE_NAMES);
		expect(new Set(names).size).toBe(names.length);
	});

	test("an address with no name here has none", () => {
		expect(nameOf("/nowhere")).toBeUndefined();
	});
});
