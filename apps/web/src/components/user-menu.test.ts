import { describe, expect, test } from "bun:test";
import type { AccountMenuVariant } from "./user-menu";
import { menuSections } from "./user-menu";

const OWN_PAGE_RE = /^\/|updatenight\.com/;
const VARIANTS: AccountMenuVariant[] = ["avatar", "chip", "tab"];

function hrefs(isAdmin: boolean, variant: AccountMenuVariant, ads: boolean) {
	return menuSections(isAdmin, variant, ads)
		.flat()
		.map((item) => ("href" in item ? item.href : undefined));
}

describe("the account menu and the advertising plans", () => {
	test("has no Advertise row while the plans are off", () => {
		for (const variant of VARIANTS) {
			for (const isAdmin of [false, true]) {
				expect(hrefs(isAdmin, variant, false)).not.toContain("/advertise");
			}
		}
	});

	test("links to the plans while they are on", () => {
		for (const variant of VARIANTS) {
			expect(hrefs(false, variant, true)).toContain("/advertise");
		}
	});
});

describe("the account menu and the rail", () => {
	test("the rail's menu has the Profile and Docs rows the rail left out", () => {
		const rows = hrefs(false, "chip", false);
		expect(rows[0]).toBe("/profile");
		expect(rows).toContain("/docs");
		// Saved is a row of the rail, so its menu does not repeat it.
		expect(rows).not.toContain("/library");
	});

	test("the other menus keep Saved; only the phone's leaves Docs to Browse", () => {
		expect(hrefs(false, "avatar", false)).toContain("/library");
		expect(hrefs(false, "tab", false)).toContain("/library");
		expect(hrefs(false, "avatar", false)).toContain("/docs");
		expect(hrefs(false, "tab", false)).not.toContain("/docs");
	});
});

describe("the account menu and direct messages", () => {
	const row = (variant: AccountMenuVariant, unread?: number | null) =>
		menuSections(false, variant, false, unread)
			.flat()
			.find((item) => "href" in item && item.href === "/messages");

	test("has no Messages row while they are off or not known yet", () => {
		for (const variant of VARIANTS) {
			expect(row(variant)).toBeUndefined();
			expect(row(variant, null)).toBeUndefined();
		}
	});

	test("every menu has the row while they are on, with how much is unread", () => {
		for (const variant of VARIANTS) {
			expect(row(variant, 0)?.label).toBe("Messages");
			expect(row(variant, 0)?.badge ?? 0).toBe(0);
			expect(row(variant, 3)?.badge).toBe(3);
		}
	});
});

describe("the account menu and your requests", () => {
	const row = (variant: AccountMenuVariant, answers?: number | null) =>
		menuSections(false, variant, false, null, answers)
			.flat()
			.find((item) => "href" in item && item.href === "/account/requests");

	test("every menu has the row once the person asked for a tool", () => {
		for (const variant of VARIANTS) {
			expect(row(variant)).toBeUndefined();
			expect(row(variant, 0)?.label).toBe("Your requests");
			expect(row(variant, 2)?.badge).toBe(2);
		}
	});
});

describe("the account menu and your insights", () => {
	test("every menu leads to your followers and views", () => {
		for (const variant of VARIANTS) {
			const rows = hrefs(false, variant, false);
			expect(rows).toContain("/insights");
		}
	});
});

describe("the account menu and your todos", () => {
	test("every menu leads to the Todos tab of your page", () => {
		for (const variant of VARIANTS) {
			expect(hrefs(false, variant, false)).toContain("/profile?tab=todos");
		}
	});
});

describe("the account menu and your page", () => {
	test("has one way to your page: no separate portfolio row", () => {
		for (const variant of VARIANTS) {
			const rows = hrefs(false, variant, false);
			expect(rows).not.toContain("/portfolio");
			// The chip has a Profile row; the other two open on a profile row.
			expect(rows.filter((href) => href === "/profile")).toHaveLength(
				variant === "chip" ? 1 : 0
			);
		}
	});
});

describe("the account menu and the docs (#223)", () => {
	test("CLI, MCP and skill rows open our docs pages in the same tab", () => {
		for (const variant of VARIANTS) {
			const rows = menuSections(false, variant, false).flat();
			for (const [label, href] of [
				["CLI", "/docs/cli"],
				["MCP server", "/docs/mcp"],
				["Agent skill", "/docs/skill"],
			]) {
				const row = rows.find((item) => item.label === label);
				expect(row && "href" in row ? row.href : undefined).toBe(href);
				expect(row && "external" in row ? row.external : undefined).not.toBe(
					true
				);
			}
		}
	});

	test("no row sends one of our own pages to a new tab", () => {
		for (const variant of VARIANTS) {
			for (const item of menuSections(true, variant, true).flat()) {
				if ("external" in item && item.external) {
					expect(item.href).not.toMatch(OWN_PAGE_RE);
				}
			}
		}
	});
});
