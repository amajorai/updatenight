// A style file that is lost on the way (#458). The page asks for it once more
// by itself and looks as it should, without loading again. When the file stays
// away, the page loads again once and then stays as it is.

import assert from "node:assert/strict";

const PAGE = "/directory?type=tools";
const STYLES = (url) =>
	url.pathname.startsWith("/_next/static/") && url.pathname.endsWith(".css");
const SETTLE_MS = 1500;

/** What the page has of its styles, and how often it was loaded. */
const look = () => ({
	font: getComputedStyle(document.body).fontFamily,
	rules: [...document.styleSheets]
		.filter((sheet) => sheet.href)
		.reduce((sum, sheet) => {
			try {
				return sum + sheet.cssRules.length;
			} catch {
				// The lost one: its rules cannot be read.
				return sum;
			}
		}, 0),
});

/** Counts how often the page itself is loaded. */
function countLoads(page) {
	const loads = { count: 0 };
	page.on("request", (request) => {
		if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
			loads.count += 1;
		}
	});
	return loads;
}

export const scenes = [
	{
		// The browser says in the console that the first try was dropped.
		expected: ["Failed to load resource", ".css"],
		name: "lost-once",
		play: async ({ open, page, shot }) => {
			// First of all, as WebKit keeps a file it has loaded in memory.
			const lost = new Set();
			await page.route(STYLES, (route) => {
				const url = new URL(route.request().url());
				if (url.searchParams.has("again")) {
					return route.continue();
				}
				lost.add(url.pathname);
				return route.abort();
			});
			const loads = countLoads(page);
			await open(PAGE);
			await page.waitForTimeout(SETTLE_MS);
			assert.ok(lost.size > 0, "a style file was dropped");
			const mended = await page.evaluate(look);
			assert.equal(loads.count, 1, "the page did not load again");
			await shot("1-mended");
			await page.unroute(STYLES);
			await open(PAGE);
			const whole = await page.evaluate(look);
			assert.ok(whole.rules > 0, "the page has styles");
			assert.deepEqual(mended, whole);
		},
	},
	{
		expected: ["Failed to load resource", ".css"],
		name: "gone",
		play: async ({ open, page }) => {
			await page.route(STYLES, (route) => route.abort());
			const loads = countLoads(page);
			// The page loads again while it opens.
			await open(PAGE).catch(() => null);
			await page.waitForTimeout(SETTLE_MS * 2);
			assert.equal(loads.count, 2, "the page loaded again once");
		},
	},
];
