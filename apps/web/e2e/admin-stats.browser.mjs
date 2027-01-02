// View counts in the browser: the admin Stats page for staff in each range,
// its refusal for a normal user, and the view counts a normal user sees on a
// post page, a news story page and the home feed. Each runs on a desktop
// (1440 by 900), an iPad (820 by 1180) and a phone (390 by 844), light and
// dark, against the mock API of the admin workflow tests.
//
// Run: node --test --test-force-exit --test-concurrency=1 apps/web/e2e/admin-stats.browser.mjs
// With STATS_SHOTS=<folder> it also saves a screenshot of each page.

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
import {
	STATS_POST_BODY,
	STATS_POST_ID,
	STATS_POST_VIEWS,
	STATS_STORY_ID,
	STATS_STORY_TITLE,
	STATS_STORY_VIEWS,
	seedStatsContent,
	statsFor,
	viewCalls,
} from "./admin-workflows.mock-stats.mjs";

const SHOTS = process.env.STATS_SHOTS;
if (SHOTS) {
	mkdirSync(SHOTS, { recursive: true });
}

const VIEWPORTS = {
	desktop: { width: 1440, height: 900 },
	ipad: { width: 820, height: 1180 },
	phone: { width: 390, height: 844 },
};
const THEMES = ["light", "dark"];
const number = new Intl.NumberFormat("en-US");
const POST_VIEWS_TITLE = `${STATS_POST_VIEWS} views`;
// 1234 views read "1.2K" next to the eye.
const COMPACT_POST_VIEWS = /^1\.2K\b/;
const UNIQUE_VIEWERS = /^[\d,]+ unique viewers?$/;

/** Opens a page of one role in one viewport and theme, and keeps its errors. */
async function openPage(role, viewportName, theme, path) {
	resetMockState();
	seedStatsContent();
	const page = await pageForRole(role);
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		// A failed request of a part of the page the mock does not serve is
		// not this test's; script errors and React warnings are.
		if (
			message.type() === "error" &&
			!message.text().startsWith("Failed to load resource")
		) {
			errors.push(message.text());
		}
	});
	await page.setViewportSize(VIEWPORTS[viewportName]);
	await page
		.context()
		.addInitScript((value) => localStorage.setItem("theme", value), theme);
	page.setDefaultTimeout(30_000);
	await page.goto(`${webUrl}${path}`, { waitUntil: "load" });
	await page.waitForLoadState("networkidle").catch(() => undefined);
	const dark = await page.evaluate(() =>
		document.documentElement.classList.contains("dark")
	);
	assert.equal(dark, theme === "dark", `${path}: the ${theme} theme is off`);
	return { errors, page };
}

async function settle(page) {
	await page.waitForLoadState("networkidle").catch(() => undefined);
	await page.waitForTimeout(400);
}

async function shoot(page, label, fullPage = false) {
	if (SHOTS) {
		await page.screenshot({ fullPage, path: join(SHOTS, `${label}.png`) });
	}
}

/** Nothing on the page is wider than the screen. */
async function assertNoSideScroll(page, label) {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth
	);
	assert.ok(
		overflow <= 1,
		`${label}: the page scrolls sideways by ${overflow}px`
	);
}

/** An open counts once a person is at the page: a move of the mouse. */
async function waitForViewCall(page, call, label) {
	await page.mouse.move(40, 40);
	await page.mouse.move(60, 60);
	const deadline = Date.now() + 15_000;
	while (!viewCalls.includes(call)) {
		assert.ok(Date.now() < deadline, `${label}: the open was not counted`);
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
}

/** The Stats page of one range: its range switch, numbers, chart and lists. */
async function assertStatsPage(page, days, label) {
	const data = statsFor(days);
	await page
		.locator('nav[aria-label="Range"] [aria-current="page"]', {
			hasText: `${days} days`,
		})
		.waitFor();
	await page.getByRole("heading", { name: "Stats" }).first().waitFor();
	await page.getByText(`Last ${days} days`, { exact: true }).waitFor();
	await page
		.getByText(number.format(data.totals.views), { exact: true })
		.first()
		.waitFor();
	const chart = page.locator('[data-slot="chart"][role="img"]');
	await chart.waitFor();
	await chart
		.locator(".recharts-bar-rectangle path, .recharts-rectangle")
		.first()
		.waitFor();
	const bars = await chart
		.locator(".recharts-bar-rectangle path, .recharts-rectangle")
		.count();
	assert.ok(bars >= days, `${label}: ${bars} bars drawn for ${days} days`);
	const box = await chart.boundingBox();
	assert.ok(box && box.width > 200 && box.height > 200, `${label}: chart box`);
	for (const heading of [
		"From visitor to member",
		"Sign-ups per week",
		"Top entries",
		"Top posts",
		"Top news",
	]) {
		await page.getByText(heading, { exact: true }).waitFor();
	}
	await page.getByRole("link", { name: STATS_POST_BODY }).first().waitFor();
	const empty = await page.getByText("No views in this range.").count();
	assert.equal(empty, days === 7 ? 1 : 0, `${label}: empty top lists`);
	if (days !== 7) {
		await page.getByRole("link", { name: STATS_STORY_TITLE }).first().waitFor();
	}
	await assertNoSideScroll(page, label);
}

/** Hovering the chart shows the day with its views per kind. */
async function assertDayTooltip(page, label) {
	const chart = page.locator('[data-slot="chart"][role="img"]');
	await chart.scrollIntoViewIfNeeded();
	const box = await chart.boundingBox();
	assert.ok(box, `${label}: chart box`);
	await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5);
	const tooltip = page.locator(".recharts-tooltip-wrapper");
	await tooltip.getByText(UNIQUE_VIEWERS).waitFor();
	for (const kind of ["Entries", "Posts", "News"]) {
		await tooltip.getByText(kind, { exact: true }).waitFor();
	}
}

/** The top lists are below the fold: one shot of each end. */
async function shootLists(page, label) {
	if (!SHOTS) {
		return;
	}
	await page.mouse.move(0, 0);
	await page.getByText("Top entries", { exact: true }).scrollIntoViewIfNeeded();
	await settle(page);
	await shoot(page, `${label}-lists`);
	await page.getByText("Top news", { exact: true }).scrollIntoViewIfNeeded();
	await settle(page);
	await shoot(page, `${label}-lists-end`);
}

const CASES = [
	{
		name: "admin-stats",
		role: "admin",
		path: "/admin/stats",
		async check(page, label) {
			await assertStatsPage(page, 7, `${label}-7`);
			await settle(page);
			await shoot(page, `${label}-7`, true);
			await shootLists(page, `${label}-7`);
			for (const days of [30, 90]) {
				await page
					.locator('nav[aria-label="Range"]')
					.getByRole("link", { exact: true, name: `${days} days` })
					.click();
				await page.waitForURL(`**/admin/stats?days=${days}`);
				await assertStatsPage(page, days, `${label}-${days}`);
				await settle(page);
				await shoot(page, `${label}-${days}`, true);
				if (days === 30) {
					await assertDayTooltip(page, `${label}-${days}`);
					await settle(page);
					await shoot(page, `${label}-${days}-tooltip`);
				}
				await shootLists(page, `${label}-${days}`);
			}
		},
	},
	{
		name: "user-refused",
		role: "user",
		path: "/admin/stats",
		async check(page, label) {
			await page.getByText("Admin access required", { exact: true }).waitFor();
			assert.equal(
				await page.locator('[data-slot="chart"]').count(),
				0,
				`${label}: a normal user sees the chart`
			);
			assert.equal(
				await page.getByText("Top entries", { exact: true }).count(),
				0,
				`${label}: a normal user sees the top lists`
			);
			await shoot(page, label);
		},
	},
	{
		name: "post-page",
		role: "user",
		path: `/posts/${STATS_POST_ID}`,
		async check(page, label) {
			await page.getByText(STATS_POST_BODY).first().waitFor();
			const count = page
				.locator(`span[title="${POST_VIEWS_TITLE}"]:visible`)
				.first();
			await count.waitFor();
			assert.match(await count.innerText(), COMPACT_POST_VIEWS);
			await waitForViewCall(page, `post ${STATS_POST_ID}`, label);
			await assertNoSideScroll(page, label);
			await shoot(page, label);
		},
	},
	{
		name: "news-page",
		role: "user",
		path: `/news/${STATS_STORY_ID}`,
		async check(page, label) {
			await page.getByRole("heading", { name: STATS_STORY_TITLE }).waitFor();
			await page
				.getByText(`${STATS_STORY_VIEWS} views`, { exact: true })
				.waitFor();
			await waitForViewCall(page, `news ${STATS_STORY_ID}`, label);
			await assertNoSideScroll(page, label);
			await shoot(page, label);
		},
	},
	{
		name: "home-feed",
		role: "user",
		path: "/",
		async check(page, label) {
			await page.getByText(STATS_POST_BODY).first().waitFor();
			const count = page
				.locator(`span[title="${POST_VIEWS_TITLE}"]:visible`)
				.first();
			await count.waitFor();
			await count.scrollIntoViewIfNeeded();
			assert.match(await count.innerText(), COMPACT_POST_VIEWS);
			await assertNoSideScroll(page, label);
			await settle(page);
			await shoot(page, label);
		},
	},
];

describe("view counts and the admin Stats page", () => {
	before(startBrowserFixture, { timeout: 180_000 });
	after(stopBrowserFixture);

	for (const viewportName of Object.keys(VIEWPORTS)) {
		for (const theme of THEMES) {
			for (const item of CASES) {
				const label = `${viewportName}-${theme}-${item.name}`;
				it(label, { timeout: 180_000 }, async () => {
					const { errors, page } = await openPage(
						item.role,
						viewportName,
						theme,
						item.path
					);
					try {
						await item.check(page, label);
						assert.deepEqual(errors, [], `${label}: errors on the page`);
					} catch (error) {
						if (SHOTS) {
							await page
								.screenshot({ path: join(SHOTS, `${label}-failed.png`) })
								.catch(() => undefined);
						}
						throw error;
					} finally {
						await page.context().close();
					}
				});
			}
		}
	}
});
