import { describe, expect, it } from "bun:test";
import {
	ADMIN_GROUPS,
	ADMIN_HOME,
	ADMIN_HOME_TAB,
	ADMIN_TABS,
	adminMoreGroups,
	isAdminActive,
	visibleAdminGroups,
} from "./admin-nav.ts";

const allHrefs = ADMIN_GROUPS.flatMap((group) =>
	group.links.map((link) => link.href)
);

describe("admin phone bar", () => {
	it("has four tabs, each a section of the sidebar", () => {
		const tabs = [ADMIN_HOME_TAB, ...ADMIN_TABS];
		expect(tabs).toHaveLength(4);
		for (const tab of tabs) {
			expect(allHrefs).toContain(tab.href);
		}
	});

	it("puts every other section in More, once", () => {
		const tabHrefs = [ADMIN_HOME_TAB, ...ADMIN_TABS].map((tab) => tab.href);
		const more = adminMoreGroups(true, true).flatMap((group) =>
			group.links.map((link) => link.href)
		);
		expect(new Set(more).size).toBe(more.length);
		expect([...tabHrefs, ...more].sort()).toEqual([...allHrefs].sort());
	});

	it("leaves Mail addresses out until the server can serve it", () => {
		const hrefs = (mail: boolean) =>
			visibleAdminGroups(mail).flatMap((group) =>
				group.links.map((link) => link.href)
			);
		expect(hrefs(false)).not.toContain("/admin/mail");
		expect(hrefs(true)).toContain("/admin/mail");
		expect(adminMoreGroups(false).some((group) => group.label === "Team")).toBe(
			false
		);
	});

	it("leaves Socials out until the server can serve it", () => {
		const hrefs = (socials: boolean) =>
			visibleAdminGroups(true, socials).flatMap((group) =>
				group.links.map((link) => link.href)
			);
		expect(hrefs(false)).not.toContain("/admin/socials");
		expect(hrefs(true)).toContain("/admin/socials");
		expect(visibleAdminGroups(true).flatMap((g) => g.links)).not.toContainEqual(
			expect.objectContaining({ href: "/admin/socials" })
		);
		const more = (socials: boolean) =>
			adminMoreGroups(false, socials).flatMap((group) =>
				group.links.map((link) => link.href)
			);
		expect(more(false)).not.toContain("/admin/socials");
		expect(more(true)).toContain("/admin/socials");
	});

	it("lights Overview only on itself", () => {
		expect(isAdminActive("/admin", ADMIN_HOME)).toBe(true);
		expect(isAdminActive("/admin/", ADMIN_HOME)).toBe(true);
		expect(isAdminActive("/admin?tab=1", ADMIN_HOME)).toBe(true);
		expect(isAdminActive("/admin/entries", ADMIN_HOME)).toBe(false);
		expect(isAdminActive("/admin/entries/42", "/admin/entries")).toBe(true);
		expect(isAdminActive("/admin/news", "/admin/entries")).toBe(false);
		expect(isAdminActive(null, "/admin/entries")).toBe(false);
	});
});
