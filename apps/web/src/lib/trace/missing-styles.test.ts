import { describe, expect, test } from "bun:test";

import { isMissing, missingStyles } from "./missing-styles";

const FAILED = { cssRules: [] };
const LOADED = { cssRules: [{}, {}] };
const OTHER_SITE = {
	get cssRules(): never {
		throw new Error("SecurityError");
	},
};

function page(sheets: Record<string, unknown>) {
	const links = Object.entries(sheets).map(([href, sheet]) => ({
		href,
		sheet,
	}));
	return { querySelectorAll: () => links } as unknown as Document;
}

describe("missingStyles", () => {
	test("names a stylesheet that failed and one still loading", () => {
		expect(
			missingStyles(
				page({
					"https://updatenight.com/a.css": LOADED,
					"https://updatenight.com/b.css": FAILED,
					"https://updatenight.com/c.css": null,
				})
			)
		).toEqual([
			"https://updatenight.com/b.css",
			"https://updatenight.com/c.css",
		]);
	});

	test("a page with all its styles has none, and another site's is not guessed", () => {
		expect(
			missingStyles(
				page({
					"https://updatenight.com/a.css": LOADED,
					"https://other.example/x.css": OTHER_SITE,
				})
			)
		).toBeNull();
	});

	test("rules of the site's own file that cannot be read were lost", () => {
		const link = {
			href: "https://updatenight.com/a.css",
			sheet: OTHER_SITE as unknown as CSSStyleSheet,
		};
		expect(isMissing(link, "https://updatenight.com")).toBe(true);
		expect(isMissing(link, "https://other.example")).toBe(false);
	});

	test("carries at most three", () => {
		const sheets = Object.fromEntries(
			Array.from({ length: 5 }, (_, i) => [`https://x.test/${i}.css`, FAILED])
		);
		expect(missingStyles(page(sheets))).toHaveLength(3);
	});
});
