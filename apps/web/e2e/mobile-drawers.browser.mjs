// Every drawer and bottom sheet on a phone opens at most half the screen high, its
// content scrolls inside it, and the handle, header and buttons stay in view
// while it scrolls (Jia Wei's rule, 12 Dec 2026). Opens each drawer of the web
// app and admin on a phone (390 by 844), an iPad (820 by 1180) and a desktop
// (1440 by 900), light and dark, against the mock API of the admin workflow
// tests, and measures it.
//
// Run: node --test --test-force-exit apps/web/e2e/mobile-drawers.browser.mjs
// With DRAWER_SHOTS=<folder> it also saves a screenshot of each drawer, opened
// and scrolled to its end.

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

const SHOTS = process.env.DRAWER_SHOTS;
if (SHOTS) {
	mkdirSync(SHOTS, { recursive: true });
}

const VIEWPORTS = {
	phone: { width: 390, height: 844 },
	ipad: { width: 820, height: 1180 },
	desktop: { width: 1440, height: 900 },
};
const THEMES = ["light", "dark"];

// The open drawer, sheet or dialog: the card of the phone drawer (the box
// around it is as high as all its content), the shared Sheet and Credenza's
// desktop dialog.
const SURFACE =
	"[data-slot=drawer-card], [data-slot=sheet-content], [data-slot=dialog-content]";

/**
 * Clicks an entry action. On a phone the narrow action row folds Request
 * update and Share into its "More actions" menu, so that opens first. On a
 * phone that menu is a drawer with a row per action, which slides away
 * before the action's own sheet or dialog opens.
 */
async function clickEntryAction(page, selector, text) {
	// Folded actions stay mounted in a 0-size box (see OverflowRow), which
	// Playwright still counts as visible: only the ones on screen count.
	const all = page.locator(`${selector}:visible`, { hasText: text });
	const shown = await all.evaluateAll(
		(els, stash) => els.findIndex((el) => !el.closest(stash)),
		"[data-overflow-stash]"
	);
	if (shown >= 0) {
		await all.nth(shown).click();
		return;
	}
	await page
		.getByRole("button", { exact: true, name: "More actions" })
		.locator("visible=true")
		.first()
		.click();
	const menu = page.locator(
		'[data-slot=drawer-content][aria-label="More actions"]'
	);
	await menu
		.locator("[data-slot=drop-drawer-item]", { hasText: text })
		.first()
		.click();
	await menu.waitFor({ state: "detached" });
}

const CASES = [
	{
		name: "browse-sheet",
		role: null,
		path: "/",
		on: ["phone"],
		open: (page) =>
			page.getByRole("button", { exact: true, name: "Browse" }).click(),
	},
	{
		name: "side-panel",
		role: null,
		path: "/",
		on: ["phone"],
		open: (page) =>
			page
				.getByRole("button", { exact: true, name: "Open side panel" })
				.click(),
	},
	{
		name: "onboard-dialog",
		role: null,
		path: "/",
		on: ["phone", "ipad", "desktop"],
		open: (page) =>
			page.evaluate(() =>
				window.dispatchEvent(new Event("updatenight:open-agent-onboarding"))
			),
	},
	{
		name: "request-update",
		role: "user",
		path: "/tools/example-tool",
		on: ["phone", "ipad", "desktop"],
		open: (page) => clickEntryAction(page, "button", "Request update"),
	},
	{
		name: "share-sheet",
		role: null,
		path: "/tools/example-tool",
		on: ["phone"],
		open: (page) => clickEntryAction(page, "summary", "Share"),
	},
	{
		name: "agent-chat",
		role: "user",
		// The launcher opens the chat from this address, as in the AI chat link.
		path: "/?agent=open",
		on: ["phone"],
		open: (page) =>
			page.getByRole("dialog", { name: "Ask Update Night" }).waitFor(),
	},
	{
		name: "admin-more-sheet",
		role: "admin",
		path: "/admin/entries",
		on: ["phone"],
		open: (page) =>
			page.getByRole("button", { exact: true, name: "More" }).click(),
	},
	{
		name: "admin-new-entry",
		role: "admin",
		path: "/admin/entries",
		on: ["phone", "ipad", "desktop"],
		open: (page) =>
			page.getByRole("button", { name: "+ New entry" }).first().click(),
	},
];

/**
 * Measures the open surface: its box, the box that scrolls inside it, and
 * whether its header and its buttons sit inside the visible part of the card.
 */
function measure(selector) {
	const surfaces = [...document.querySelectorAll(selector)].filter((el) => {
		const r = el.getBoundingClientRect();
		const style = getComputedStyle(el);
		return (
			r.width > 0 &&
			r.height > 0 &&
			style.visibility !== "hidden" &&
			style.display !== "none"
		);
	});
	const el = surfaces.at(-1);
	if (!el) {
		return null;
	}
	const box = el.getBoundingClientRect();
	const scrollers = [el, ...el.querySelectorAll("*")].filter((node) => {
		const style = getComputedStyle(node);
		return (
			(style.overflowY === "auto" || style.overflowY === "scroll") &&
			node.scrollHeight > node.clientHeight + 1
		);
	});
	const scroller = scrollers[0] ?? null;
	const inside = (node) => {
		const r = node.getBoundingClientRect();
		return r.height > 0 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
	};
	const header = el.querySelector(
		"[data-slot=dialog-header], [data-slot=sheet-header], [data-slot=drawer-header], header"
	);
	const footer = el.querySelector("[data-slot=dialog-footer]");
	const scrollerBox = scroller?.getBoundingClientRect();
	return {
		bottom: box.bottom,
		footerInView: footer ? inside(footer) : null,
		headerInView: header ? inside(header) : null,
		height: box.height,
		scrollerInside: scrollerBox
			? scrollerBox.top >= box.top - 1 && scrollerBox.bottom <= box.bottom + 1
			: null,
		scrolls: Boolean(scroller),
		overscroll: scroller
			? getComputedStyle(scroller).overscrollBehaviorY
			: null,
		top: box.top,
	};
}

function scrollToEnd(selector) {
	const surfaces = [...document.querySelectorAll(selector)];
	const el = surfaces.at(-1);
	const scroller = [el, ...el.querySelectorAll("*")].find((node) => {
		const style = getComputedStyle(node);
		return (
			(style.overflowY === "auto" || style.overflowY === "scroll") &&
			node.scrollHeight > node.clientHeight + 1
		);
	});
	if (!scroller) {
		return false;
	}
	scroller.scrollTop = scroller.scrollHeight;
	return (
		scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
	);
}

/** Opens the drawer of one case and measures it, opened and scrolled. */
async function openAndMeasure(item, viewportName, theme, label) {
	resetMockState();
	const page = await pageForRole(item.role ?? undefined);
	try {
		await page.setViewportSize(VIEWPORTS[viewportName]);
		await page
			.context()
			.addInitScript((value) => localStorage.setItem("theme", value), theme);
		page.setDefaultTimeout(30_000);
		await page.goto(`${webUrl}${item.path}`, { waitUntil: "load" });
		await page.waitForLoadState("networkidle").catch(() => undefined);
		await item.open(page);
		await page.locator(SURFACE).last().waitFor({ state: "visible" });
		// Let the slide-in finish before measuring.
		await page.waitForTimeout(900);
		const opened = await page.evaluate(measure, SURFACE);
		if (SHOTS && !opened) {
			await page.screenshot({ path: join(SHOTS, `${label}-failed.png`) });
		}
		assert.ok(opened, `${label}: no drawer opened`);
		if (SHOTS) {
			await page.screenshot({ path: join(SHOTS, `${label}.png`) });
		}
		if (!opened.scrolls) {
			return { opened, scrolled: null };
		}
		assert.ok(
			await page.evaluate(scrollToEnd, SURFACE),
			`${label}: could not scroll to the end`
		);
		await page.waitForTimeout(300);
		const scrolled = await page.evaluate(measure, SURFACE);
		if (SHOTS) {
			await page.screenshot({ path: join(SHOTS, `${label}-scrolled.png`) });
		}
		return { opened, scrolled };
	} finally {
		await page.context().close();
	}
}

/** A phone drawer keeps its scroll inside and its header and buttons in view. */
function assertPhoneState(label, state) {
	if (state.scrolls) {
		assert.equal(
			state.overscroll,
			"contain",
			`${label}: scrolling inside the drawer can scroll the page`
		);
		assert.ok(
			state.scrollerInside,
			`${label}: the scrolling part reaches past the card`
		);
	}
	assert.notEqual(
		state.headerInView,
		false,
		`${label}: the header scrolled out of view`
	);
	assert.notEqual(
		state.footerInView,
		false,
		`${label}: the buttons are out of view`
	);
}

function assertDrawer(label, viewportName, { opened, scrolled }) {
	const viewport = VIEWPORTS[viewportName];
	// On screen: nothing above the top or below the bottom.
	assert.ok(opened.top >= 0, `${label}: top is cut off`);
	assert.ok(
		opened.bottom <= viewport.height + 1,
		`${label}: bottom is cut off`
	);
	if (viewportName !== "phone") {
		// A dialog on a wider screen keeps its buttons at the end of its content.
		assert.notEqual(
			(scrolled ?? opened).footerInView,
			false,
			`${label}: the buttons are out of view`
		);
		return;
	}
	assert.ok(
		opened.height <= viewport.height * 0.5 + 1,
		`${label}: ${Math.round(opened.height)}px is taller than half the screen`
	);
	for (const state of [opened, scrolled]) {
		if (state) {
			assertPhoneState(label, state);
		}
	}
}

describe("drawers and bottom sheets", () => {
	before(startBrowserFixture, { timeout: 180_000 });
	after(stopBrowserFixture);

	for (const item of CASES) {
		for (const viewportName of item.on) {
			for (const theme of THEMES) {
				const label = `${viewportName}-${theme}-${item.name}`;
				it(label, { timeout: 120_000 }, async () => {
					const result = await openAndMeasure(item, viewportName, theme, label);
					console.log(`DRAWER ${label} ${JSON.stringify(result)}`);
					assertDrawer(label, viewportName, result);
				});
			}
		}
	}
});
