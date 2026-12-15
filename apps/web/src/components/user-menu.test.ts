import { describe, expect, test } from "bun:test";
import type { AccountMenuVariant } from "./user-menu";
import { menuSections } from "./user-menu";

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

describe("the account menu and your stats", () => {
	test("every menu leads to your followers and views", () => {
		for (const variant of VARIANTS) {
			const rows = hrefs(false, variant, false);
			expect(rows).toContain("/portfolio/stats");
			// Right after the portfolio, where the stats belong.
			expect(rows.indexOf("/portfolio/stats")).toBe(
				rows.indexOf("/portfolio") + 1
			);
		}
	});
});
