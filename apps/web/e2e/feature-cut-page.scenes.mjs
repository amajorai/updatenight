// A page that is cut in the middle of its data, as by a connection that
// drops (#297): it comes back by itself, and when it is cut again the error
// screen stays, without a loop, and its Retry loads the page in full.

import assert from "node:assert/strict";
import { WEB } from "./real-site.stack.mjs";

const PATH = "/directory";
/** The whole page is read before it is cut, which is slow on a busy machine. */
const CUT_MS = 60_000;
const DATA = /<script[^>]*>self\.__next_f\.push/g;
/** What the cut itself makes the browser and the site say. */
const expected = ["#412", "#419", "Connection closed", "Something went wrong"];

/** The page without the second half of its data and all that follows. */
function cutShort(html) {
	const parts = [...html.matchAll(DATA)];
	assert.ok(parts.length > 3, `only ${parts.length} parts of data`);
	return html.slice(0, parts[Math.floor(parts.length / 2)].index);
}

/** Cuts the page as long as `cutting` says so, and counts its loads. */
async function cutPages(page) {
	const state = { cutting: true, loads: 0, reports: 0 };
	page.on("request", (request) => {
		if (request.url().includes("/api/client-errors")) {
			state.reports += 1;
		}
	});
	await page.route(
		(url) => url.pathname === PATH,
		async (route) => {
			if (route.request().resourceType() !== "document") {
				await route.fallback();
				return;
			}
			state.loads += 1;
			if (!state.cutting) {
				await route.fallback();
				return;
			}
			const response = await route.fetch();
			const headers = { ...response.headers() };
			for (const name of ["content-encoding", "content-length"]) {
				delete headers[name];
			}
			await route.fulfill({
				body: cutShort(await response.text()),
				headers,
				status: response.status(),
			});
		}
	);
	return state;
}

/** The whole page: its heading, its footer and no error screen. */
async function isWhole(page) {
	await page.getByRole("heading", { level: 1 }).first().waitFor();
	await page.locator("footer").waitFor();
	assert.equal(await page.getByText("Something went wrong").count(), 0);
}

const until = async (page, done, words) => {
	const end = Date.now() + 20_000;
	while (!done()) {
		assert.ok(Date.now() < end, words);
		await page.waitForTimeout(100);
	}
};

export const scenes = [
	{
		expected,
		name: "comes-back",
		play: async ({ page, quiet, shot }) => {
			const state = await cutPages(page);
			await page.goto(`${WEB}${PATH}`, {
				timeout: CUT_MS,
				waitUntil: "commit",
			});
			state.cutting = false;
			await until(page, () => state.loads === 2, "the page did not load again");
			await page.waitForLoadState("load");
			await isWhole(page);
			await quiet();
			assert.equal(state.loads, 2);
			assert.ok(state.reports >= 1, "the error was not reported");
			await shot("1-came-back-by-itself");
		},
	},
	{
		expected,
		name: "cut-again",
		play: async ({ page, shot }) => {
			const state = await cutPages(page);
			await page.goto(`${WEB}${PATH}`, {
				timeout: CUT_MS,
				waitUntil: "commit",
			});
			await until(page, () => state.loads === 2, "the page did not load again");
			await page.getByText("Something went wrong").waitFor();
			// Longer than the wait between two looks at the page.
			await page.waitForTimeout(7000);
			assert.equal(state.loads, 2, "the page loads again and again");
			await shot("2-cut-again");
			state.cutting = false;
			await page.getByRole("button", { name: "Retry" }).click();
			await until(page, () => state.loads === 3, "Retry did not load the page");
			await page.waitForLoadState("load");
			await isWhole(page);
			await shot("3-after-retry");
		},
	},
];
