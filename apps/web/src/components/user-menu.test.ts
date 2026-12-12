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
