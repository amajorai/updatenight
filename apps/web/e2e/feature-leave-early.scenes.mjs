// A person who leaves a page before all of its code is there gets the page
// they asked for (#448). Safari calls code that it drops then a failure, and
// the guard against old code loaded the page before again, in its place.

import assert from "node:assert/strict";
import { WEB } from "./real-site.stack.mjs";

const CODE_MS = 3000;
const NEXT_PAGE_MS = 2000;
const CODE = `${WEB}/_next/static/chunks/**`;
const LATE_CODE = `${WEB}/_next/static/chunks/late.js`;
const OTHER_SITE = "https://discord.com/oauth2/authorize";
const NO_WORKER = { serviceWorkers: "block" };

/** Leaves for another site while a file of code is still on its way. */
async function toAnotherSite({ page, shot }) {
	let back = false;
	const held = async (route, ms, answer) => {
		await new Promise((done) => setTimeout(done, ms));
		await (answer ? route.fulfill(answer) : route.abort()).catch(() => null);
	};
	await page.goto(`${WEB}/`, { waitUntil: "load" });
	await page.route(LATE_CODE, (route) => held(route, 2 * CODE_MS));
	await page.route(OTHER_SITE, (route) =>
		held(route, NEXT_PAGE_MS, {
			body: "<!doctype html><title>Sign in</title><h1>Sign in</h1>",
			contentType: "text/html",
		})
	);
	const late = page.waitForRequest(LATE_CODE);
	await page.evaluate((src) => {
		const script = document.createElement("script");
		script.src = src;
		document.head.append(script);
	}, LATE_CODE);
	await late;
	page.on("request", (request) => {
		back ||= request.isNavigationRequest() && request.url() === `${WEB}/`;
	});
	await page.evaluate((url) => {
		setTimeout(() => window.location.assign(url), 0);
	}, OTHER_SITE);
	await page.waitForURL(OTHER_SITE).catch((error) => {
		throw back ? new Error("the page before came back") : error;
	});
	assert.ok(!back, "the page before came back");
	await shot("2-another-site");
}

export const scenes = [
	{
		context: NO_WORKER,
		name: "a-link-at-once",
		play: async ({ page, shot }) => {
			const asked = [];
			page.on("request", (request) => {
				if (request.isNavigationRequest()) {
					asked.push(new URL(request.url()).pathname);
				}
			});
			await page.route(CODE, async (route) => {
				await new Promise((done) => setTimeout(done, CODE_MS));
				await route.continue().catch(() => null);
			});
			await page.goto(`${WEB}/`, { waitUntil: "commit" });
			// Pressed in the page itself: the page still moves under a pointer.
			await page
				.locator('a[href="/pricing"]')
				.first()
				.evaluate((link) => link.click());
			await page.waitForURL((url) => url.pathname === "/pricing");
			await page.unroute(CODE);
			await page.waitForLoadState("load");
			// Long enough for the page before to come back.
			await page.waitForTimeout(CODE_MS);
			// With its code there already, the router opens the next page itself.
			const back = asked.slice(1).includes("/");
			assert.ok(!back, `the page before came back: ${asked.join(" ")}`);
			await shot("1-pricing");
		},
	},
	{
		// Safari drops the code and never says that the page is being left.
		context: NO_WORKER,
		name: "to-another-site",
		play: toAnotherSite,
	},
	{
		// The same in a Safari that has no Navigation API yet.
		context: NO_WORKER,
		name: "to-another-site-old",
		play: async (tools) => {
			await tools.page.addInitScript(() =>
				Object.defineProperty(window, "navigation", { value: undefined })
			);
			await toAnotherSite(tools);
		},
	},
];
