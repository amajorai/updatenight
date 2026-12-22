import { describe, expect, test } from "bun:test";
import { entryLogoSrc, githubAvatarUrl } from "./entry-logo.ts";

const BRAND = "https://cdn.example.com/brand.png";
const OWN = "https://cdn.example.com/own.png";

describe("the logo of an entry", () => {
	test("the maker's logo comes first", () => {
		expect(
			entryLogoSrc({ brandLogo: BRAND, entryLogo: OWN, githubOwner: "acme" })
		).toBe(BRAND);
	});

	test("then the entry's own logo", () => {
		expect(entryLogoSrc({ entryLogo: OWN, githubOwner: "acme" })).toBe(OWN);
		expect(
			entryLogoSrc({ brandLogo: " ", entryLogo: OWN, githubOwner: "acme" })
		).toBe(OWN);
	});

	test("then the GitHub owner's avatar, at the asked size", () => {
		expect(entryLogoSrc({ githubOwner: "acme" })).toBe(
			githubAvatarUrl("acme", 64)
		);
		expect(entryLogoSrc({ entryLogo: "", githubOwner: "acme" }, 96)).toBe(
			"https://github.com/acme.png?size=96"
		);
	});

	test("a stored GitHub avatar without a size is asked for small", () => {
		expect(entryLogoSrc({ brandLogo: "https://github.com/acme.png" })).toBe(
			"https://github.com/acme.png?size=160"
		);
		const sized = "https://github.com/acme.png?size=96";
		expect(entryLogoSrc({ brandLogo: sized })).toBe(sized);
	});

	test("else nothing, for the letter tile", () => {
		expect(entryLogoSrc({})).toBeUndefined();
		expect(
			entryLogoSrc({ brandLogo: null, entryLogo: null, githubOwner: null })
		).toBeUndefined();
	});
});
