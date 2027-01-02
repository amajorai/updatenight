import { describe, expect, it } from "bun:test";
import { buildRobots, PRIVATE_PATHS, privatePaths } from "./robots";

/** Whether a crawler that follows these rules may read this path. */
function open(closed: readonly string[], path: string): boolean {
	return !closed.some((prefix) => path.startsWith(prefix));
}

describe("robots", () => {
	it("leaves the newsletter archive and its issues open", () => {
		const closed = privatePaths({ newsletter: true });
		expect(open(closed, "/newsletter")).toBe(true);
		expect(open(closed, "/newsletter/weekly-2026-12-05")).toBe(true);
	});

	it("closes the newsletter pages that carry a reader's token", () => {
		const closed = privatePaths({ newsletter: true });
		expect(open(closed, "/newsletter/confirm?token=x")).toBe(false);
		expect(open(closed, "/newsletter/preferences?token=x")).toBe(false);
		expect(open(closed, "/newsletter/unsubscribe?token=x")).toBe(false);
		for (const path of PRIVATE_PATHS) {
			expect(closed).toContain(path);
		}
	});

	it("names no newsletter path while the newsletter is not public", () => {
		const robots = buildRobots({
			newsletter: false,
			newsSitemap: false,
			siteUrl: "https://updatenight.com",
		});
		expect(JSON.stringify(robots)).not.toContain("newsletter");
		expect(privatePaths({ newsletter: false })).toEqual(PRIVATE_PATHS);
		const on = buildRobots({
			newsletter: true,
			newsSitemap: false,
			siteUrl: "https://updatenight.com",
		});
		expect(JSON.stringify(on)).toContain("/newsletter/unsubscribe");
	});

	it("closes the copies of the sign in pages, not the pages", () => {
		const closed = privatePaths({ newsletter: true });
		for (const page of ["/login", "/signup"]) {
			expect(open(closed, page)).toBe(true);
			expect(open(closed, `${page}?redirect=%2Ftools`)).toBe(false);
		}
	});

	it("closes the claim form of a publisher, not its page", () => {
		expect(PRIVATE_PATHS).toContain("/publishers/*/claim");
		expect(open(PRIVATE_PATHS, "/publishers/atlas-labs")).toBe(true);
	});

	it("names the sitemap of the site", () => {
		const robots = buildRobots({
			newsletter: true,
			newsSitemap: false,
			siteUrl: "https://updatenight.com",
		});
		expect(robots.sitemap).toEqual(["https://updatenight.com/sitemap.xml"]);
	});
});
