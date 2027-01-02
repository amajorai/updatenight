// The Following tab of the home feed (#300) and the Follow button on the
// hover cards (#301): whom to follow when there is nobody yet, the pages of
// the tab, the tab after a reload and after Back, a group of a followed topic
// (#694), and the card by mouse and by keyboard.
//
// Run: node --test --test-force-exit --test-concurrency=1 apps/web/e2e/following.browser.mjs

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

const PAGE = 20;
const QUIET_MS = 3000;
const ROW = /^Followed post \d+$/;
const DANA_BUTTON = /^Follow(ing)? Dana Builder$/;
const TIMEOUT = { timeout: 120_000 };

const post = (at) => ({
	author: { handle: "dana", name: "Dana Builder" },
	body: `Followed post ${at}`,
	createdAt: new Date(Date.now() - at * 60_000).toISOString(),
	id: `c0ffee0000000000000001${String(at).padStart(2, "0")}`,
	likeCount: 0,
	liked: false,
	replyCount: 0,
	replyToId: null,
	rootId: null,
	tags: [],
	target: null,
});

/**
 * Answers the reads of follows from here: Dana is the one to follow, with 30
 * posts. Returns what the page asked for.
 */
async function stubFollows(page, { followed = false, own = false } = {}) {
	const seen = { followed, puts: 0 };
	await page.route("**/api/follows/person/dana*", (route) => {
		const method = route.request().method();
		if (method === "PUT") {
			seen.puts += 1;
			seen.followed = true;
		} else if (method === "DELETE") {
			seen.followed = false;
		}
		return route.fulfill({
			json: {
				followed: seen.followed,
				followers: seen.followed ? 1 : 0,
				following: 0,
				own,
			},
		});
	});
	await page.route("**/api/community/people/dana", (route) =>
		route.fulfill({
			json: {
				posts: [],
				profile: { displayName: "Dana Builder", handle: "dana" },
				projects: [],
			},
		})
	);
	await page.route("**/api/feed/following/suggestions", (route) =>
		route.fulfill({
			json: {
				items: [
					{
						followers: 4,
						key: "dana",
						kind: "person",
						name: "Dana Builder",
						summary: "Builds small tools",
					},
				],
			},
		})
	);
	await page.route("**/api/feed/following?*", (route) => {
		const from = Number(
			new URL(route.request().url()).searchParams.get("after") ?? 0
		);
		const all = seen.followed
			? Array.from({ length: 30 }, (_, at) => ({
					kind: "post",
					post: post(at),
				}))
			: [];
		return route.fulfill({
			json: {
				following: seen.followed ? 1 : 0,
				items: all.slice(from, from + PAGE),
				next: from + PAGE < all.length ? String(from + PAGE) : null,
			},
		});
	});
	return seen;
}

/**
 * Opens an address and waits until the page stays: the dev server loads it
 * again after its first compile, and a press before that is lost.
 */
async function open(page, url) {
	let last = Date.now();
	page.on("framenavigated", () => {
		last = Date.now();
	});
	await page.goto(url);
	const deadline = Date.now() + 40_000;
	while (Date.now() - last < QUIET_MS && Date.now() < deadline) {
		await page.waitForTimeout(100);
	}
}

const tab = (page) =>
	page
		.getByRole("navigation", { name: "Sort the feed" })
		.getByRole("link", { name: "Following" });

const firstPost = (page) => page.getByText("Followed post 0", { exact: true });

async function waitCurrent(page) {
	await page
		.locator('nav[aria-label="Sort the feed"] a[aria-current="page"]', {
			hasText: "Following",
		})
		.waitFor();
}

/** The feed with a post of Dana's, and her name on it. */
async function openRow(role, options) {
	resetMockState();
	state.communityPosts.push(post(0));
	const page = await pageForRole(role);
	const seen = await stubFollows(page, options);
	await open(page, `${webUrl}/?sort=recent`);
	const name = page
		.locator('[data-hover-card="person"]', { hasText: "Dana Builder" })
		.first();
	await name.waitFor();
	return { name, page, seen };
}

const buttonOf = (page, name) =>
	page.getByRole("button", { exact: true, name });

const viewLink = (page) =>
	page.getByRole("link", { exact: true, name: "View profile" });

describe("following", () => {
	before(startBrowserFixture, { timeout: 180_000 });
	after(stopBrowserFixture);

	it("suggests whom to follow, then shows their posts", TIMEOUT, async () => {
		resetMockState();
		const page = await pageForRole("user");
		await stubFollows(page);
		await open(page, webUrl);
		await tab(page).click();
		await page.getByText("Builds small tools").waitFor();
		const show = buttonOf(page, "Show my feed");
		assert.equal(await show.isDisabled(), true);
		await buttonOf(page, "Follow Dana Builder").click();
		await buttonOf(page, "Following Dana Builder").waitFor();
		await show.click();
		await firstPost(page).waitFor();
	});

	it(
		"loads each post once and keeps the tab on reload and Back",
		TIMEOUT,
		async () => {
			resetMockState();
			const page = await pageForRole("user");
			await stubFollows(page, { followed: true });
			await open(page, webUrl);
			await tab(page).click();
			await waitCurrent(page);
			await firstPost(page).waitFor();
			assert.equal(new URL(page.url()).searchParams.get("sort"), "following");
			await page
				.getByText("Followed post 19", { exact: true })
				.scrollIntoViewIfNeeded();
			await page.getByText("Followed post 29", { exact: true }).waitFor();
			const rows = await page.getByText(ROW).allTextContents();
			assert.equal(rows.length, 30);
			assert.equal(new Set(rows).size, 30);

			await page.reload();
			await waitCurrent(page);
			await firstPost(page).waitFor();

			await page
				.locator('a[href="/directory"], a[href="/news"]')
				.locator("visible=true")
				.first()
				.click();
			await page.waitForURL((url) =>
				["/directory", "/news"].includes(url.pathname)
			);
			await page.goBack();
			await waitCurrent(page);
			await firstPost(page).waitFor();
		}
	);

	it("opens a group of a topic, also after Back", TIMEOUT, async () => {
		resetMockState();
		const page = await pageForRole("user");
		await stubFollows(page, { followed: true });
		const topic = { key: "ai-agents", kind: "tag", name: "#ai-agents" };
		const ids = [1, 2, 3].map((at) => post(at).id);
		await page.route("**/api/feed/following?*", (route) =>
			route.fulfill({
				json: {
					following: 1,
					items: [
						{
							id: ids[0],
							ids,
							itemKind: "post",
							kind: "group",
							names: ["Dana Builder"],
							topic,
							total: 3,
						},
						{ from: topic, kind: "post", post: post(0) },
					],
					next: null,
				},
			})
		);
		await page.route("**/api/feed/following/group?*", (route) =>
			route.fulfill({
				json: {
					items: [1, 2, 3].map((at) => ({ kind: "post", post: post(at) })),
				},
			})
		);
		await open(page, `${webUrl}/?sort=following`);
		await firstPost(page).waitFor();
		const from = page.getByText("From #ai-agents", { exact: true });
		assert.equal(await from.count(), 2);
		const group = page.getByRole("button", { name: "3 new posts" });
		assert.equal(await page.getByText(ROW).count(), 1);
		await group.click();
		await page.getByText("Followed post 3", { exact: true }).waitFor();

		await page
			.locator('a[href="/directory"], a[href="/news"]')
			.locator("visible=true")
			.first()
			.click();
		await page.waitForURL((url) =>
			["/directory", "/news"].includes(url.pathname)
		);
		await page.goBack();
		await waitCurrent(page);
		await page.getByText("Followed post 3", { exact: true }).waitFor();
	});

	it("asks a visitor who opens the address to sign in", TIMEOUT, async () => {
		resetMockState();
		const page = await pageForRole(null);
		await page.route("**/api/feed/following*", (route) =>
			route.fulfill({ json: { error: "Sign in" }, status: 401 })
		);
		await page.goto(`${webUrl}/?sort=following`);
		await page.getByText("Sign in to see who you follow").waitFor();
	});

	it("the card's Follow moves nothing beside it", TIMEOUT, async () => {
		const { name, page, seen } = await openRow("user");
		await name.hover();
		const follow = buttonOf(page, "Follow Dana Builder");
		await follow.waitFor();
		await page.waitForTimeout(400);
		const was = await viewLink(page).boundingBox();
		await follow.click();
		await buttonOf(page, "Following Dana Builder").waitFor();
		const now = await viewLink(page).boundingBox();
		assert.equal(Math.round(now.x), Math.round(was.x));
		assert.equal(Math.round(now.width), Math.round(was.width));
		assert.equal(seen.puts, 1);
		// The press is the button's alone: the row did not open.
		assert.equal(new URL(page.url()).pathname, "/");
	});

	it("your own card has no Follow", TIMEOUT, async () => {
		const { name, page } = await openRow("user", { own: true });
		await name.hover();
		await viewLink(page).waitFor();
		await page.waitForTimeout(400);
		const buttons = page.getByRole("button", { name: DANA_BUTTON });
		assert.equal(await buttons.count(), 0);
	});

	it("the card sends a visitor to sign up", TIMEOUT, async () => {
		const { name, page, seen } = await openRow(null);
		await name.hover();
		await buttonOf(page, "Follow Dana Builder").click();
		await page.waitForURL((url) => url.pathname === "/signup");
		// Back to the row the card stood on, where the follow is done.
		assert.equal(
			new URL(page.url()).searchParams.get("redirect"),
			"/?sort=recent"
		);
		assert.equal(seen.puts, 0);
	});

	it("the card works with the keyboard alone", TIMEOUT, async () => {
		const { name, page, seen } = await openRow("user");
		// Arrive with real keys: focus() alone does not count as the keyboard.
		// The dev server can load the page once more, which drops the focus.
		const follow = buttonOf(page, "Follow Dana Builder");
		for (let tries = 0; tries < 5 && !(await follow.isVisible()); tries++) {
			await name.focus();
			await page.keyboard.press("Shift+Tab");
			await page.keyboard.press("Tab");
			await page.waitForTimeout(2000);
		}
		await follow.waitFor();
		await page.keyboard.press("Tab");
		assert.equal(
			await page.evaluate(() => document.activeElement?.textContent),
			"Follow"
		);
		await page.keyboard.press("Enter");
		await buttonOf(page, "Following Dana Builder").waitFor();
		assert.equal(seen.puts, 1);
		await page.keyboard.press("Shift+Tab");
		assert.equal(
			await page.evaluate(() =>
				document.activeElement?.getAttribute("data-hover-card")
			),
			"person"
		);
	});
});
