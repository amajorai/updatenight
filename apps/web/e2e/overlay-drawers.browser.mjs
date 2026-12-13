// On a phone every menu, popover and dialog opens as the bottom drawer, at
// most half the screen with its content scrolling inside; on an iPad and a
// desktop it stays the menu, popover or dialog it was (Jia Wei's rule, 13 Dec
// 2026). Taps each trigger with touch on a phone (390 by 844) and an iPad
// (820 by 1180), clicks it on a desktop (1440 by 900), light and dark, as a
// visitor, a signed-in user and staff, against the mock API of the admin
// workflow tests.
//
// Run: node --test --test-force-exit --test-concurrency=1 apps/web/e2e/overlay-drawers.browser.mjs
// With OVERLAY_SHOTS=<folder> it also saves a screenshot of each one open.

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

const SHOTS = process.env.OVERLAY_SHOTS;
if (SHOTS) {
	mkdirSync(SHOTS, { recursive: true });
}

const VIEWPORTS = {
	phone: {
		hasTouch: true,
		isMobile: true,
		viewport: { width: 390, height: 844 },
	},
	ipad: {
		hasTouch: true,
		isMobile: true,
		viewport: { width: 820, height: 1180 },
	},
	desktop: { viewport: { width: 1440, height: 900 } },
};
const THEMES = ["light", "dark"];

const DRAWER = "[data-slot=drawer-content]";
const MENU = "[data-slot=dropdown-menu-content]";
const POPOVER = "[data-slot=popover-content]";
const DIALOG = "[data-slot=dialog-content]";
const MORE_ACTIONS = /^More actions for /;

/** Pages opened with touch, so their triggers are tapped, not clicked. */
const touchPages = new WeakSet();

/** The first visible element of a locator, tapped on touch screens. */
async function press(page, locator) {
	const target = locator.locator("visible=true").first();
	await target.waitFor({ state: "visible" });
	if (touchPages.has(page)) {
		await target.tap();
	} else {
		await target.click();
	}
}

const CASES = [
	{
		name: "account-menu",
		role: "user",
		path: "/",
		desktop: MENU,
		// The bottom bar's You tab below 1024px (phones and iPads), the header's
		// account button on a desktop.
		open: (page, viewport) =>
			viewport === "desktop"
				? press(page, page.getByRole("button", { name: "Account menu" }))
				: press(page, page.locator("nav button", { hasText: "You" })),
	},
	{
		name: "account-menu-staff",
		role: "admin",
		path: "/",
		desktop: MENU,
		// The bottom bar's You tab below 1024px (phones and iPads), the header's
		// account button on a desktop.
		open: (page, viewport) =>
			viewport === "desktop"
				? press(page, page.getByRole("button", { name: "Account menu" }))
				: press(page, page.locator("nav button", { hasText: "You" })),
	},
	{
		name: "search",
		role: null,
		path: "/",
		desktop: DIALOG,
		// The bottom bar's Search tab on phones; the header's search elsewhere.
		open: (page, viewport) =>
			viewport === "phone"
				? press(page, page.locator("nav button", { hasText: "Search" }))
				: page.evaluate(() =>
						window.dispatchEvent(new Event("updatenight:open-search"))
					),
	},
	{
		name: "card-more-actions",
		role: "user",
		path: "/tools",
		desktop: MENU,
		open: (page) =>
			press(page, page.getByRole("button", { name: MORE_ACTIONS })),
	},
	{
		name: "save-popover",
		role: "user",
		path: "/tools",
		desktop: POPOVER,
		open: (page) =>
			press(page, page.getByRole("button", { name: "Save to library" })),
	},
	{
		name: "agent-settings",
		role: "user",
		path: "/?agent=open",
		desktop: POPOVER,
		open: async (page) => {
			await page.getByRole("dialog", { name: "Ask Update Night" }).waitFor();
			await press(page, page.getByRole("button", { name: "Agent settings" }));
		},
	},
	{
		name: "admin-grid-filter",
		role: "admin",
		path: "/admin/entries",
		desktop: POPOVER,
		open: (page) =>
			press(page, page.getByRole("button", { exact: true, name: "Filter" })),
	},
	{
		name: "admin-grid-sort",
		role: "admin",
		path: "/admin/entries",
		desktop: POPOVER,
		open: (page) =>
			press(page, page.getByRole("button", { exact: true, name: "Sort" })),
	},
	{
		name: "admin-grid-columns",
		role: "admin",
		path: "/admin/entries",
		desktop: POPOVER,
		// The column picker shows from 1024px up, like the grid's wide layout.
		viewports: ["desktop"],
		open: (page) =>
			press(page, page.getByRole("combobox", { name: "Toggle columns" })),
	},
];

/** The visible boxes of each kind of surface, and the drawer's scroll box. */
function measure({ drawer, kinds }) {
	const visible = (selector) =>
		[...document.querySelectorAll(selector)].filter((el) => {
			const r = el.getBoundingClientRect();
			const style = getComputedStyle(el);
			return (
				r.width > 0 &&
				r.height > 0 &&
				style.visibility !== "hidden" &&
				style.display !== "none"
			);
		});
	const counts = Object.fromEntries(
		Object.entries(kinds).map(([name, selector]) => [
			name,
			visible(selector).length,
		])
	);
	const card = visible(drawer).at(-1);
	if (!card) {
		return { counts, drawer: null };
	}
	const box = card.getBoundingClientRect();
	const body = card.querySelector("[data-slot=drawer-body]");
	const bodyStyle = body ? getComputedStyle(body) : null;
	// Menu rows that draw no words or label: an empty row is a dead button.
	const blankRows = [
		...card.querySelectorAll(
			"[data-slot^=drop-drawer-item], [data-slot=drop-drawer-checkbox-item], [data-slot=drop-drawer-radio-item], [data-slot=drop-drawer-sub-trigger]"
		),
	].filter(
		(row) => !(row.innerText.trim() || row.getAttribute("aria-label"))
	).length;
	return {
		counts,
		drawer: {
			blankRows,
			bottom: box.bottom,
			height: box.height,
			text: card.innerText.trim().slice(0, 200),
			overflowY: bodyStyle?.overflowY ?? null,
			overscroll: bodyStyle?.overscrollBehaviorY ?? null,
			top: box.top,
		},
	};
}

async function openAndMeasure(item, viewportName, theme, label) {
	resetMockState();
	const page = await pageForRole(
		item.role ?? undefined,
		VIEWPORTS[viewportName]
	);
	if (VIEWPORTS[viewportName].hasTouch) {
		touchPages.add(page);
	}
	try {
		await page
			.context()
			.addInitScript((value) => localStorage.setItem("theme", value), theme);
		page.setDefaultTimeout(30_000);
		await page.goto(`${webUrl}${item.path}`, { waitUntil: "load" });
		await page.waitForLoadState("networkidle").catch(() => undefined);
		try {
			await item.open(page, viewportName);
			await page
				.locator(viewportName === "phone" ? DRAWER : item.desktop)
				.locator("visible=true")
				.last()
				.waitFor({ state: "visible", timeout: 10_000 });
		} catch (error) {
			if (SHOTS) {
				await page.screenshot({
					path: join(SHOTS, `${label}-failed.jpg`),
					quality: 60,
				});
			}
			throw error;
		}
		// Let the slide-in finish before measuring.
		await page.waitForTimeout(900);
		const result = await page.evaluate(measure, {
			drawer: DRAWER,
			kinds: { dialog: DIALOG, drawer: DRAWER, menu: MENU, popover: POPOVER },
		});
		if (SHOTS) {
			await page.screenshot({ path: join(SHOTS, `${label}.jpg`), quality: 60 });
		}
		return result;
	} finally {
		await page.context().close();
	}
}

function assertOverlay(label, viewportName, result) {
	if (viewportName !== "phone") {
		assert.equal(
			result.counts.drawer,
			0,
			`${label}: a drawer opened off a phone`
		);
		return;
	}
	const { drawer } = result;
	assert.ok(drawer, `${label}: no drawer opened`);
	assert.equal(result.counts.menu, 0, `${label}: a dropdown opened on a phone`);
	assert.equal(
		result.counts.popover,
		0,
		`${label}: a popover opened on a phone`
	);
	const height = VIEWPORTS.phone.viewport.height;
	assert.ok(
		drawer.height <= height * 0.5 + 1,
		`${label}: ${Math.round(drawer.height)}px is taller than half the screen`
	);
	assert.ok(
		drawer.top >= 0 && drawer.bottom <= height + 1,
		`${label}: cut off`
	);
	assert.ok(drawer.text.length > 0, `${label}: the drawer shows no words`);
	assert.equal(
		drawer.blankRows,
		0,
		`${label}: ${drawer.blankRows} rows show no words`
	);
	if (drawer.overflowY !== null) {
		assert.equal(drawer.overflowY, "auto", `${label}: content does not scroll`);
		assert.equal(
			drawer.overscroll,
			"contain",
			`${label}: scroll leaks to the page`
		);
	}
}

describe("menus, popovers and dialogs on phones, iPads and desktops", () => {
	before(startBrowserFixture, { timeout: 180_000 });
	after(stopBrowserFixture);

	for (const item of CASES) {
		for (const viewportName of item.viewports ?? Object.keys(VIEWPORTS)) {
			for (const theme of THEMES) {
				const label = `${viewportName}-${theme}-${item.name}`;
				it(label, { timeout: 120_000 }, async () => {
					const result = await openAndMeasure(item, viewportName, theme, label);
					console.log(`OVERLAY ${label} ${JSON.stringify(result)}`);
					assertOverlay(label, viewportName, result);
				});
			}
		}
	}
});
