import { describe, expect, test } from "bun:test";
import { toOrgSlug } from "./org-slug";

const PUBLISHER_ADDRESS = /^publisher-[a-z0-9]+$/;

describe("the address made from the name of a publisher", () => {
	test("keeps letters and numbers and joins the rest with one dash", () => {
		expect(toOrgSlug("  Acme & Sons, Inc. 2 ")).toBe("acme-sons-inc-2");
	});

	test("turns accents into the plain letter", () => {
		expect(toOrgSlug("Société Générale")).toBe("societe-generale");
	});

	test("spells letters that have no plain form", () => {
		expect(toOrgSlug("Łódź Straße")).toBe("lodz-strasse");
		expect(toOrgSlug("Ærø Smørrebrød")).toBe("aero-smorrebrod");
		expect(toOrgSlug("Đà Nẵng")).toBe("da-nang");
	});

	test("gives a name without Latin letters an address of its own", () => {
		const names = ["株式会社", "Яндекс", "Ελλάδα", "شركة"];
		const slugs = names.map(toOrgSlug);
		for (const slug of slugs) {
			expect(slug).toMatch(PUBLISHER_ADDRESS);
		}
		expect(new Set(slugs).size).toBe(names.length);
		// The same name keeps its address while the dialog is open.
		expect(toOrgSlug("株式会社 ")).toBe(toOrgSlug("株式会社"));
	});

	test("has no address without a name", () => {
		expect(toOrgSlug("")).toBe("");
		expect(toOrgSlug("   ")).toBe("");
	});
});
