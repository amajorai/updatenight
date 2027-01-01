// The open left menu never lies over the page: the page gives way to it, at
// every desktop width, at the top and over a scrolled feed, however the menu
// was opened (#234). The menu has no fill, so any overlap reads as text on
// text.
//
// Run: node --test --test-force-exit apps/web/e2e/rail-room.browser.mjs
// With WEB_E2E_BROWSER=webkit it runs in the engine of Safari (#235).

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
	pageForRole,
	startBrowserFixture,
	stopBrowserFixture,
	webUrl,
} from "./admin-workflows.fixture.mjs";
import { resetMockState } from "./admin-workflows.mock-events.mjs";
import { state } from "./admin-workflows.state.mjs";

const WIDTHS = [1024, 1100, 1200, 1280, 1366, 1440, 1700, 1920];
const CLOSED_MAX = 110;
const OPEN_MIN = 200;
/** Longer than the 340ms the menu takes, and its 110ms wait to close. */
const SETTLE_MS = 700;
const LONG_NAME = "Maximiliana Featherstonehaugh-Cholmondeley the Third";

function seedFeed() {
	resetMockState();
	state.profile.name = LONG_NAME;
	for (let at = 0; at < 24; at += 1) {
		state.communityPosts.push({
			author: { handle: "e2e-user", name: "E2E User" },
			body: `Post ${at}. ${"Words that wrap when the column narrows. ".repeat(6)}`,
			createdAt: new Date(Date.now() - at * 60_000).toISOString(),
			id: `c0ffee0000000000000000${String(at).padStart(2, "0")}`,
			likeCount: 0,
			liked: false,
			replyCount: 0,
			replyToId: null,
			rootId: null,
			tags: [],
			target: null,
		});
	}
}

/**
 * Where the menu and the page are, and every page element that lies under
 * something the menu shows. Decoration that takes no pointer does not count,
 * and neither does the account menu, which has a surface of its own.
 */
function measure() {
	const rail = document.querySelector("[data-site-rail]");
	const main = rail.closest("main");
	const railBox = rail.getBoundingClientRect();
	const column = document.querySelector("[data-page-column]");
	const covered = new Set();
	for (const item of rail.querySelectorAll("a, button, img, svg, span")) {
		const box = item.getBoundingClientRect();
		const right = Math.min(box.right, railBox.right);
		for (let x = box.left + 1; x < right; x += 8) {
			for (let y = box.top + 1; y < box.bottom; y += 8) {
				for (const under of document.elementsFromPoint(x, y)) {
					if (
						main.contains(under) &&
						!(rail.contains(under) || under.contains(rail))
					) {
						covered.add(`${under.tagName} ${under.className}`);
					}
				}
			}
		}
	}
	const { left, width } = column.getBoundingClientRect();
	return {
		covered: [...covered],
		left,
		rail: railBox.width,
		sideways: main.scrollWidth - main.clientWidth,
		width,
	};
}

/** Scrolls past this many posts, so the next one is the one being read. */
function readFrom(past) {
	window.readPost = document.querySelectorAll("main article")[past];
	if (past > 0) {
		window.readPost.scrollIntoView({ behavior: "instant", block: "start" });
	}
}

/** How far down the screen the post being read is. */
function readingPlace() {
	return window.readPost.getBoundingClientRect().top;
}

async function openHome(contextOptions) {
	const page = await pageForRole("user", contextOptions);
	await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
	await page.waitForLoadState("networkidle");
	await page.getByText("Post 0.").first().waitFor();
	return page;
}

function assertClear(found, where) {
	assert.ok(found.rail >= OPEN_MIN, `${where}: the menu did not open`);
	assert.deepEqual(found.covered, [], `${where}: the menu covers the page`);
	assert.ok(
		found.left >= found.rail - 0.5,
		`${where}: the page starts at ${found.left}, inside the ${found.rail}px menu`
	);
	assert.equal(found.sideways, 0, `${where}: the page scrolls sideways`);
}

describe("the page gives way to the open left menu", () => {
	before(startBrowserFixture, { timeout: 180_000 });
	after(stopBrowserFixture);

	it("under the pointer, at every width, and the feed keeps its place", {
		timeout: 240_000,
	}, async () => {
		seedFeed();
		for (const width of WIDTHS) {
			const page = await openHome({ viewport: { width, height: 900 } });
			for (const past of [0, 8]) {
				const where = `${width}px, ${past} posts down`;
				await page.mouse.move(width / 2, 450);
				await page.evaluate(readFrom, past);
				await page.waitForTimeout(SETTLE_MS);
				const closed = await page.evaluate(measure);
				assert.ok(closed.rail <= CLOSED_MAX, `${where}: the menu is open`);
				const place = await page.evaluate(readingPlace);

				await page.mouse.move(40, 450);
				await page.waitForTimeout(SETTLE_MS);
				const open = await page.evaluate(measure);
				assertClear(open, where);
				if (closed.left >= open.rail) {
					assert.equal(open.left, closed.left, `${where}: moved for nothing`);
				}
				if (past > 0) {
					const moved = (await page.evaluate(readingPlace)) - place;
					assert.ok(
						Math.abs(moved) <= 2,
						`${where}: the post being read moved ${moved}px`
					);
				}

				await page.mouse.move(width / 2, 450);
				await page.waitForTimeout(SETTLE_MS);
				const again = await page.evaluate(measure);
				assert.equal(again.left, closed.left, `${where}: did not come back`);
				assert.equal(again.width, closed.width, `${where}: stayed narrow`);
			}
			await page.context().close();
		}
	});

	// Safari has scroll anchoring only from version 27. Without it, only the
	// page's own code (components/shell/held-place.ts) keeps the place.
	it("the feed keeps its place in a browser without scroll anchoring", {
		timeout: 180_000,
	}, async () => {
		seedFeed();
		const reflowed = [];
		for (const width of [1024, 1100, 1200, 1280]) {
			const page = await openHome({ viewport: { width, height: 900 } });
			await page.addStyleTag({
				content: "main, main * { overflow-anchor: none !important; }",
			});
			await page.mouse.move(width / 2, 450);
			await page.evaluate(readFrom, 8);
			await page.waitForTimeout(SETTLE_MS);
			const place = await page.evaluate(readingPlace);
			const scrolled = () =>
				page.evaluate(() => document.querySelector("main").scrollTop);
			const start = await scrolled();

			for (const round of ["first", "second"]) {
				for (const [step, x] of [
					["open", 40],
					["closed", width / 2],
				]) {
					await page.mouse.move(x, 450);
					await page.waitForTimeout(SETTLE_MS);
					const moved = (await page.evaluate(readingPlace)) - place;
					assert.ok(
						Math.abs(moved) <= 2,
						`${width}px, ${round} time ${step}: the post moved ${moved}px`
					);
					if (step === "open" && (await scrolled()) !== start) {
						reflowed.push(width);
					}
				}
			}

			// A click on the page while the menu still closes: no jump.
			await page.evaluate(() => {
				window.addEventListener(
					"click",
					(event) => {
						event.preventDefault();
						event.stopPropagation();
					},
					{ capture: true }
				);
			});
			await page.mouse.move(40, 450);
			await page.waitForTimeout(SETTLE_MS);
			await page.mouse.move(width / 2, 450);
			await page.mouse.down();
			await page.mouse.up();
			await page.waitForTimeout(SETTLE_MS);
			const clicked = (await page.evaluate(readingPlace)) - place;
			assert.ok(
				Math.abs(clicked) <= 2,
				`${width}px: a click while the menu closes moved the post ${clicked}px`
			);

			// Where that click scrolls the page, as the new posts button does, the
			// hold does not pull it back.
			await page.mouse.move(40, 450);
			await page.waitForTimeout(SETTLE_MS);
			await page.mouse.move(width / 2, 450);
			await page.mouse.down();
			await page.evaluate(() => {
				document
					.querySelector("main")
					.scrollTo({ behavior: "instant", top: 0 });
			});
			await page.mouse.up();
			await page.waitForTimeout(SETTLE_MS);
			assert.equal(await scrolled(), 0, `${width}px: the click was undone`);
			await page.evaluate(readFrom, 8);
			await page.waitForTimeout(SETTLE_MS);

			// The reader's own scroll wins over the hold.
			await page.mouse.move(40, 450);
			await page.mouse.wheel(0, 400);
			await page.waitForTimeout(SETTLE_MS);
			const after = (await page.evaluate(readingPlace)) - place;
			assert.ok(after < -150, `${width}px: the wheel was undone (${after}px)`);
			await page.context().close();
		}
		// At some widths no line breaks elsewhere, so nothing has to move. Where
		// that is true of all of them, this test proves nothing.
		assert.ok(reflowed.length > 0, "the posts above never got taller");
	});

	// On a busy computer the menu starts to move late, and still moves when it
	// would have been done.
	it("the feed keeps its place when the menu is slow", {
		timeout: 120_000,
	}, async () => {
		seedFeed();
		const page = await openHome({ viewport: { width: 1024, height: 900 } });
		await page.addStyleTag({
			content: `main, main * { overflow-anchor: none !important; }
				.rail-room, .rail-balance { transition-delay: 700ms !important; }`,
		});
		await page.mouse.move(512, 450);
		await page.evaluate(readFrom, 8);
		await page.waitForTimeout(2 * SETTLE_MS);
		const place = await page.evaluate(readingPlace);
		const scrolled = () =>
			page.evaluate(() => document.querySelector("main").scrollTop);
		const start = await scrolled();
		for (const [step, x] of [
			["open", 40],
			["closed", 512],
		]) {
			await page.mouse.move(x, 450);
			await page.waitForTimeout(700 + 2 * SETTLE_MS);
			const moved = (await page.evaluate(readingPlace)) - place;
			assert.ok(Math.abs(moved) <= 2, `${step}: the post moved ${moved}px`);
			if (step === "open") {
				assert.notEqual(await scrolled(), start, "nothing had to move");
			}
		}
		await page.context().close();
	});

	// The news page: pictures get smaller with the column, so the text under
	// them moves while the menu is open. It has to come back when it closes.
	it("a page with pictures is back where it was when the menu closes", {
		timeout: 120_000,
	}, async () => {
		seedFeed();
		for (const anchoring of [true, false]) {
			for (const width of [1024, 1200]) {
				const where = `${width}px, anchoring ${anchoring}`;
				const page = await openHome({ viewport: { width, height: 900 } });
				if (!anchoring) {
					await page.addStyleTag({
						content: "main, main * { overflow-anchor: none !important; }",
					});
				}
				await page.evaluate(() => {
					for (const post of document.querySelectorAll("main article")) {
						const picture = document.createElement("div");
						picture.style.cssText = "aspect-ratio: 16 / 9; width: 100%";
						post.before(picture);
					}
				});
				await page.mouse.move(width / 2, 450);
				await page.evaluate(readFrom, 8);
				// Only the last bit of the picture above the post still shows, so it
				// is out of view once the menu made it smaller.
				await page.evaluate(() => {
					document.querySelector("main").scrollTop -= 12;
				});
				await page.waitForTimeout(SETTLE_MS);
				const place = await page.evaluate(readingPlace);
				for (const round of ["first", "second"]) {
					await page.mouse.move(40, 450);
					await page.waitForTimeout(SETTLE_MS);
					await page.mouse.move(width / 2, 450);
					await page.waitForTimeout(SETTLE_MS);
					const moved = (await page.evaluate(readingPlace)) - place;
					assert.ok(
						Math.abs(moved) <= 2,
						`${where}, ${round} time: the page came back ${moved}px off`
					);
				}
				await page.context().close();
			}
		}
	});

	it("with the keyboard in it, and a long name ends in the menu", {
		timeout: 120_000,
	}, async () => {
		seedFeed();
		const page = await openHome({ viewport: { width: 1100, height: 900 } });
		await page.keyboard.press("Tab");
		await page.waitForTimeout(SETTLE_MS);
		assertClear(await page.evaluate(measure), "keyboard");
		const chip = page.getByRole("button", { name: "Account menu" });
		const name = chip.getByText(LONG_NAME);
		const [nameBox, dots, rail] = await Promise.all([
			name.boundingBox(),
			chip.locator("svg").last().boundingBox(),
			page.locator("[data-site-rail]").boundingBox(),
		]);
		assert.ok(nameBox.x + nameBox.width <= dots.x, "the name runs on");
		assert.ok(dots.x + dots.width <= rail.x + rail.width, "the dots are out");
		await page.context().close();
	});

	it("on a tablet with no hover: one tap opens a page or the account menu", {
		timeout: 120_000,
	}, async () => {
		seedFeed();
		const page = await openHome({
			hasTouch: true,
			isMobile: true,
			viewport: { width: 1180, height: 820 },
		});
		await page.getByRole("button", { name: "Account menu" }).tap();
		await page.getByRole("menuitem", { name: "Profile" }).waitFor();
		await page.waitForTimeout(SETTLE_MS);
		assertClear(await page.evaluate(measure), "account menu");
		await page.keyboard.press("Escape");

		const rail = page.locator("[data-site-rail]");
		await rail.getByRole("link", { name: "News" }).tap();
		await page.waitForURL("**/news");
		await page.goBack();
		await page.waitForURL(`${webUrl}/`);
		await page.waitForTimeout(SETTLE_MS);
		const back = await page.evaluate(measure);
		assert.ok(back.rail <= CLOSED_MAX, "the menu stayed open after Back");
		await page.context().close();
	});

	// The end of the feed can be jumped over: by the End key, or by dragging the
	// scrollbar. No rows come while the reader is in the footer, but they have to
	// come once the last post is back in view.
	it("a reader who jumped to the footer gets more posts on the way back", {
		timeout: 120_000,
	}, async () => {
		seedFeed();
		const [first] = state.communityPosts;
		const page = await openHome({ viewport: { width: 1280, height: 700 } });
		const asked = [];
		await page.route("**/api/community/feed?*", async (route) => {
			const at = new URL(route.request().url()).searchParams.get("page");
			if (!at || at === "1") {
				await route.fallback();
				return;
			}
			asked.push(at);
			await route.fulfill({
				json: {
					items: Array.from({ length: 20 }, (_, item) => ({
						...first,
						body: `Later post ${at}-${item}.`,
						id: `c0ffee00000000000000${at.padStart(2, "0")}${String(item).padStart(2, "0")}`,
					})),
					limit: 20,
					page: Number(at),
					total: 400,
				},
			});
		});
		await page.evaluate(() => {
			const main = document.querySelector("main");
			main.scrollTo({ behavior: "instant", top: main.scrollHeight });
		});
		await page.waitForTimeout(SETTLE_MS);
		assert.deepEqual(asked, [], "the footer loaded more posts");
		await page.evaluate(() => {
			[...document.querySelectorAll("main article")]
				.at(-1)
				.scrollIntoView({ behavior: "instant", block: "center" });
		});
		await page.getByText("Later post 2-0.").waitFor({ timeout: 10_000 });
		await page.context().close();
	});
});
