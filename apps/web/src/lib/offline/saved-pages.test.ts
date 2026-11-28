import { describe, expect, test } from "bun:test";
import { type StoredPageEntry, toSavedPages } from "./saved-pages";

const ORIGIN = "https://app.test";

function entry(
	path: string,
	cachedAt: number,
	title = "",
	origin = ORIGIN
): StoredPageEntry {
	return {
		url: `${origin}${path}`,
		cachedAt,
		title: encodeURIComponent(title),
	};
}

describe("pages listed on the offline page", () => {
	test("newest first, with title and path", () => {
		const pages = toSavedPages(
			[
				entry("/tools", 1000, "Tools | Update Night"),
				entry("/news", 3000, "News | Update Night"),
				entry(
					"/tools/cursor?tab=files",
					2000,
					"Cursor: AI editor | Update Night"
				),
			],
			ORIGIN
		);
		expect(pages.map((page) => page.path)).toEqual([
			"/news",
			"/tools/cursor?tab=files",
			"/tools",
		]);
		expect(pages.map((page) => page.title)).toEqual([
			"News",
			"Cursor: AI editor",
			"Tools",
		]);
	});

	test("RSC payloads, the offline page and other origins are left out", () => {
		const pages = toSavedPages(
			[
				entry("/tools", 1, "Tools"),
				entry("/tools?_rsc=abc12", 2),
				entry("/offline", 3, "Offline"),
				entry("/tools", 4, "Other", "https://other.test"),
				{ url: "not a url", cachedAt: 5, title: "" },
			],
			ORIGIN
		);
		expect(pages.map((page) => page.path)).toEqual(["/tools"]);
	});

	test("at most 30", () => {
		const entries = Array.from({ length: 45 }, (_, index) =>
			entry(`/tools/${index}`, index, `Tool ${index}`)
		);
		const pages = toSavedPages(entries, ORIGIN);
		expect(pages).toHaveLength(30);
		expect(pages[0]?.path).toBe("/tools/44");
		expect(pages[29]?.path).toBe("/tools/15");
	});

	test("a page without a readable title shows its path", () => {
		const pages = toSavedPages(
			[
				entry("/library", 1),
				{ url: `${ORIGIN}/cart`, cachedAt: 2, title: "%E0%A4%A" },
			],
			ORIGIN
		);
		expect(pages.map((page) => page.title)).toEqual(["/cart", "/library"]);
	});
});
