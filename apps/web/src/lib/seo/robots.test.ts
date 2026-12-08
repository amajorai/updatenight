import { describe, expect, it } from "bun:test";
import { buildRobots, PRIVATE_PATHS } from "./robots";

/** Whether a crawler that follows PRIVATE_PATHS may read this path. */
function open(path: string): boolean {
	return !PRIVATE_PATHS.some((prefix) => path.startsWith(prefix));
}

describe("robots", () => {
	it("leaves the newsletter archive and its issues open", () => {
		expect(open("/newsletter")).toBe(true);
		expect(open("/newsletter/weekly-2026-12-05")).toBe(true);
	});

	it("closes the newsletter pages that carry a reader's token", () => {
		expect(open("/newsletter/confirm?token=x")).toBe(false);
		expect(open("/newsletter/preferences?token=x")).toBe(false);
		expect(open("/newsletter/unsubscribe?token=x")).toBe(false);
	});

	it("names the sitemap of the site", () => {
		const robots = buildRobots({
			newsSitemap: false,
			siteUrl: "https://updatenight.com",
		});
		expect(robots.sitemap).toEqual(["https://updatenight.com/sitemap.xml"]);
	});
});
