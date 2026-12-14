// The admin's tab bar on phones (Jia Wei, 10 Dec 2026): four tabs and More at
// the foot of a phone, More opens a drawer with every other section, and the
// desktop keeps its sidebar with no bar. Runs against the mock API of the
// admin workflow tests, signed in as an admin, light and dark.
//
// Run: node --test --test-force-exit apps/web/e2e/admin-phone-nav.browser.mjs
// With ADMIN_NAV_SHOTS=<folder> it also saves a screenshot of each step.

import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import {
	pageForRole,
	startBrowserFixture,
	stopBrowserFixture,
	webUrl,
} from "./admin-workflows.fixture.mjs";
import { resetMockState } from "./admin-workflows.mock-events.mjs";

const SHOTS = process.env.ADMIN_NAV_SHOTS;
if (SHOTS) {
	mkdirSync(SHOTS, { recursive: true });
}

const STATS_URL = /\/admin\/stats/;
const TRAILING_SLASH = /\/$/;

const PHONE = {
	hasTouch: true,
	isMobile: true,
	viewport: { width: 390, height: 844 },
};
const DESKTOP = { viewport: { width: 1440, height: 900 } };

async function open(options, theme, path) {
	resetMockState();
	const page = await pageForRole("admin", options);
	await page
		.context()
		.addInitScript((value) => localStorage.setItem("theme", value), theme);
	page.setDefaultTimeout(30_000);
	await page.goto(`${webUrl}${path}`, { waitUntil: "load" });
	await page.waitForLoadState("networkidle").catch(() => undefined);
	return page;
}

async function shot(page, name) {
	if (SHOTS) {
		await page.waitForTimeout(400);
		await page.screenshot({ path: join(SHOTS, `${name}.png`) });
	}
}

describe("admin phone tab bar", () => {
	before(startBrowserFixture, { timeout: 180_000 });
	after(stopBrowserFixture);

	for (const theme of ["light", "dark"]) {
		it(`phone-${theme}`, { timeout: 180_000 }, async () => {
			const page = await open(PHONE, theme, "/admin/entries");
			try {
				const bar = page.getByRole("navigation", { name: "Admin sections" });
				await bar.waitFor({ state: "visible" });
				assert.equal(
					await page
						.getByRole("navigation", { exact: true, name: "Admin" })
						.isVisible(),
					false,
					"the sidebar shows on a phone"
				);
				for (const name of ["Entries", "News", "Overview", "Publishers"]) {
					assert.ok(
						await bar.getByRole("link", { exact: true, name }).isVisible(),
						`no ${name} tab`
					);
				}
				assert.equal(
					await bar
						.getByRole("link", { exact: true, name: "Entries" })
						.getAttribute("aria-current"),
					"page"
				);
				const box = await bar.boundingBox();
				assert.ok(box && box.y + box.height <= 845, "the bar is off screen");
				await shot(page, `phone-${theme}-entries`);

				await bar.getByRole("button", { exact: true, name: "More" }).tap();
				const drawer = page.locator("[data-slot=drawer-content]").last();
				await drawer.waitFor({ state: "visible" });
				await page.waitForTimeout(900);
				const drawerBox = await drawer.boundingBox();
				assert.ok(
					drawerBox && drawerBox.height <= 844 * 0.5 + 1,
					"the More drawer is taller than half the screen"
				);
				const more = drawer.getByRole("navigation", {
					name: "More admin sections",
				});
				for (const name of [
					"Stats",
					"Scrape",
					"Claims",
					"Deals",
					"Reports",
					"Users",
				]) {
					assert.ok(
						(await more.getByRole("link", { exact: true, name }).count()) === 1,
						`More has no ${name}`
					);
				}
				assert.equal(
					await more
						.getByRole("link", { exact: true, name: "Entries" })
						.count(),
					0,
					"More repeats a tab"
				);
				await shot(page, `phone-${theme}-more`);

				await more.getByRole("link", { exact: true, name: "Stats" }).tap();
				await page.waitForURL(STATS_URL);
				await drawer.waitFor({ state: "hidden" });
				assert.equal(
					await bar
						.getByRole("button", { exact: true, name: "More" })
						.getAttribute("data-active"),
					"true",
					"More does not light on a section it holds"
				);
				await shot(page, `phone-${theme}-stats`);

				await bar.getByRole("link", { exact: true, name: "Overview" }).tap();
				await page.waitForURL(
					(url) => url.pathname.replace(TRAILING_SLASH, "") === "/admin"
				);
				assert.equal(
					await bar
						.getByRole("link", { exact: true, name: "Overview" })
						.getAttribute("aria-current"),
					"page"
				);
				await shot(page, `phone-${theme}-overview`);
			} finally {
				await page.context().close();
			}
		});

		it(`desktop-${theme}`, { timeout: 120_000 }, async () => {
			const page = await open(DESKTOP, theme, "/admin/entries");
			try {
				const sidebar = page.getByRole("navigation", {
					exact: true,
					name: "Admin",
				});
				await sidebar.waitFor({ state: "visible" });
				assert.equal(
					await page
						.getByRole("navigation", { name: "Admin sections" })
						.isVisible(),
					false,
					"the phone bar shows on a desktop"
				);
				assert.equal(
					await sidebar
						.getByRole("link", { exact: true, name: "Entries" })
						.getAttribute("aria-current"),
					"page"
				);
				await shot(page, `desktop-${theme}-entries`);
			} finally {
				await page.context().close();
			}
		});
	}
});
