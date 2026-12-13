import { describe, expect, test } from "bun:test";
import { ADS_ENABLED } from "./ads-flag";
import {
	COMMUNITY_NAV,
	FOOTER_COLUMNS,
	footerColumns,
	isActive,
	isAnyActive,
	isBarePage,
	isItemActive,
	PRIMARY_NAV,
} from "./nav";

describe("isActive", () => {
	test("matches the route and nested routes", () => {
		expect(isActive("/tools", "/tools")).toBe(true);
		expect(isActive("/tools/cursor", "/tools")).toBe(true);
		expect(isActive("/libraries/shadcn/button", "/libraries")).toBe(true);
	});

	test("matches whole segments only", () => {
		expect(isActive("/toolsy", "/tools")).toBe(false);
		expect(isActive("/mcp-guide", "/mcp")).toBe(false);
	});

	test("root only matches itself", () => {
		expect(isActive("/", "/")).toBe(true);
		expect(isActive("/tools", "/")).toBe(false);
	});

	test("ignores query and hash, tolerates trailing slash in href", () => {
		expect(isActive("/news?page=2", "/news")).toBe(true);
		expect(isActive("/admin/entries", "/admin/")).toBe(true);
		expect(isActive("/administer", "/admin/")).toBe(false);
	});

	test("handles a missing pathname", () => {
		expect(isActive(null, "/tools")).toBe(false);
	});

	test("extra prefixes light the item", () => {
		const people = COMMUNITY_NAV.find((item) => item.label === "People");
		expect(people && isItemActive("/people/ada", people)).toBe(true);
	});

	test("a shared stack lights Stacks", () => {
		const stacks = COMMUNITY_NAV.find((item) => item.label === "Stacks");
		expect(stacks && isItemActive("/stacks/abcdefgh1234", stacks)).toBe(true);
	});
});

describe("isAnyActive", () => {
	test("spots a kind page", () => {
		expect(isAnyActive("/skills/foo", PRIMARY_NAV)).toBe(true);
		expect(isAnyActive("/pricing", PRIMARY_NAV)).toBe(false);
	});
});

describe("isBarePage", () => {
	test("the sign in pages and the device code have no shell", () => {
		for (const path of [
			"/login",
			"/login?redirect=%2Fstacks%2Fyours",
			"/signup",
			"/forgot-password",
			"/reset-password",
			"/device",
			"/device/approve",
		]) {
			expect(isBarePage(path)).toBe(true);
		}
	});

	test("every other page keeps it", () => {
		for (const path of ["/", "/pricing", "/onboarding", "/devices", "/admin"]) {
			expect(isBarePage(path)).toBe(false);
		}
		expect(isBarePage(null)).toBe(false);
	});
});

describe("the footer and the advertising plans", () => {
	function footerHrefs(columns: ReturnType<typeof footerColumns>) {
		return columns.flatMap((column) => column.items.map((item) => item.href));
	}

	test("has no Advertise link while the plans are off", () => {
		expect(footerHrefs(footerColumns("/docs"))).not.toContain("/advertise");
		expect(footerHrefs(footerColumns("/docs", { ads: false }))).not.toContain(
			"/advertise"
		);
	});

	test("links to the plans while they are on", () => {
		expect(footerHrefs(footerColumns("/docs", { ads: true }))).toContain(
			"/advertise"
		);
	});

	test("the footer in use follows the flag of this build", () => {
		expect(footerHrefs(FOOTER_COLUMNS).includes("/advertise")).toBe(
			ADS_ENABLED
		);
	});
});
