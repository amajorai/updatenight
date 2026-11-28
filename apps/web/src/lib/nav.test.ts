import { describe, expect, test } from "bun:test";
import {
	COMMUNITY_NAV,
	HOME_HREF,
	isActive,
	isAnyActive,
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
});

describe("nav config", () => {
	test("primary nav is the hub in order", () => {
		expect(PRIMARY_NAV.map((item) => item.label)).toEqual([
			"Tools",
			"Skills",
			"MCP servers",
			"Components",
			"News",
		]);
	});

	test("home points at the directory for now", () => {
		expect(HOME_HREF).toBe("/directory");
	});

	test("isAnyActive spots a kind page", () => {
		expect(isAnyActive("/skills/foo", PRIMARY_NAV)).toBe(true);
		expect(isAnyActive("/pricing", PRIMARY_NAV)).toBe(false);
	});
});
