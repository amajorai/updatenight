// What a viewer changes stays changed when they leave the page and come
// back with Back or Forward, or reload it: the router keeps pages from
// before the change, and every copy of a like or a save must still show it
// (Jia Wei's rule, 13 Dec 2026). Also: search opens results from a phone,
// with the keyboard's Search key and with the search button.
//
// Run: node --test --test-force-exit --test-concurrency=1 apps/web/e2e/state-back-forward.browser.mjs

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
	pageForRole,
	startBrowserFixture,
	stopBrowserFixture,
	webUrl,
} from "./admin-workflows.fixture.mjs";
import { resetMockState } from "./admin-workflows.mock-events.mjs";
import { waitForMockState } from "./admin-workflows.page-helpers.mjs";
import { state } from "./admin-workflows.state.mjs";

/** The first visible match, so copies hidden at this size are skipped. */
function firstVisible(locator) {
	return locator.locator("visible=true").first();
}

const LIKE = /^Like(, [\d,]+ likes?)?$/;
const OPEN_THREAD = /replies?, open the thread/;
const POST_ID = "c0ffee000000000000000001";
const PHONE = {
	hasTouch: true,
	isMobile: true,
	viewport: { width: 390, height: 844 },
};

function seedPost() {
	state.communityPosts.push({
		author: { handle: "e2e-user", name: "E2E User" },
		body: "A post to like and leave",
		createdAt: new Date().toISOString(),
		id: POST_ID,
		likeCount: 0,
		liked: false,
		replyCount: 0,
		replyToId: null,
		rootId: null,
		tags: [],
		target: null,
	});
}

/** Leaves by a link in the page, so the router keeps the page left behind. */
async function leaveByLink(page) {
	const link = page
		.locator('a[href="/directory"], a[href="/news"]')
		.locator("visible=true")
		.first();
	await link.click();
	await page.waitForURL((url) =>
		["/directory", "/news"].includes(url.pathname)
	);
}

async function likePressed(page) {
	const button = page.getByRole("button", { name: LIKE }).first();
	await button.waitFor();
	return (await button.getAttribute("aria-pressed")) === "true";
}

/** Waits for the first like button on the page to show `pressed`. */
async function expectLike(page, pressed, where) {
	const deadline = Date.now() + 10_000;
	while (Date.now() < deadline) {
		if ((await likePressed(page)) === pressed) {
			return;
		}
		await page.waitForTimeout(100);
	}
	assert.fail(`${where}: the like shows ${pressed ? "not liked" : "liked"}`);
}

describe("changes survive Back, Forward and reload", () => {
	before(startBrowserFixture, { timeout: 180_000 });
	after(stopBrowserFixture);

	it("a like made on one page shows on the other copies after Back and Forward", {
		timeout: 120_000,
	}, async () => {
		resetMockState();
		seedPost();
		const page = await pageForRole("user");
		try {
			await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await page.getByText("A post to like and leave").first().waitFor();

			// Like in the feed, then open the thread: the thread shows it.
			await page.getByRole("button", { name: LIKE }).first().click();
			await waitForMockState(
				"the like to persist",
				() => state.communityPosts[0]?.liked === true
			);
			await page.getByRole("link", { name: OPEN_THREAD }).first().click();
			await page.waitForURL(`**/posts/${POST_ID}`);
			await expectLike(page, true, "thread after liking in the feed");

			// Take it back on the thread, then Back to the feed the router kept.
			await page.getByRole("button", { name: LIKE }).first().click();
			await waitForMockState(
				"the unlike to persist",
				() => state.communityPosts[0]?.liked === false
			);
			await page.goBack();
			await page.waitForURL(`${webUrl}/`);
			await expectLike(page, false, "feed after Back");

			// Like again in the feed, then Forward to the thread it kept.
			await page.getByRole("button", { name: LIKE }).first().click();
			await waitForMockState(
				"the second like to persist",
				() => state.communityPosts[0]?.liked === true
			);
			await page.goForward();
			await page.waitForURL(`**/posts/${POST_ID}`);
			await expectLike(page, true, "thread after Forward");

			await page.reload({ waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await expectLike(page, true, "thread after reload");
		} finally {
			await page.context().close();
		}
	});

	it("a save shows on the page Back returns to, and after reload", {
		timeout: 120_000,
	}, async () => {
		resetMockState();
		state.saves = [];
		state.collections = [];
		const page = await pageForRole("user");
		try {
			await page.goto(`${webUrl}/tools/example-tool`, {
				waitUntil: "domcontentloaded",
			});
			await page.waitForLoadState("networkidle");
			// The entry's own bookmark comes first; related cards below have theirs.
			await firstVisible(
				page.getByRole("button", { name: "Save Example tool" })
			).click();
			await page.getByText("Added to Saved", { exact: true }).waitFor();
			await waitForMockState(
				"the save to persist",
				() => state.saves.length === 1
			);
			await page.keyboard.press("Escape");

			await leaveByLink(page);
			await page.goBack();
			await page.waitForURL("**/tools/example-tool");
			await firstVisible(
				page.getByRole("button", { name: "Example tool saved, open options" })
			).waitFor();

			await page.reload({ waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await firstVisible(
				page.getByRole("button", { name: "Example tool saved, open options" })
			).waitFor();

			// Removed, left and come back to: it stays removed.
			await firstVisible(
				page.getByRole("button", { name: "Example tool saved, open options" })
			).click();
			await firstVisible(
				page.getByRole("button", { name: "Remove from Saved" })
			).click();
			await waitForMockState(
				"the unsave to persist",
				() => state.saves.length === 0
			);
			await leaveByLink(page);
			await page.goBack();
			await page.waitForURL("**/tools/example-tool");
			await firstVisible(
				page.getByRole("button", { name: "Save Example tool" })
			).waitFor();
			assert.equal(
				await page
					.getByRole("button", { name: "Example tool saved, open options" })
					.count(),
				0
			);
		} finally {
			await page.context().close();
		}
	});

	it("a list shows what is saved after a reload, with one request", {
		timeout: 120_000,
	}, async () => {
		resetMockState();
		state.collections = [];
		state.saves = [
			{ _id: "save-1", collectionIds: [], entryId: { _id: "entry-1" } },
		];
		const page = await pageForRole("user");
		try {
			await page.goto(`${webUrl}/tools`, { waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			const saved = firstVisible(
				page.getByRole("button", { name: "Example tool saved, open options" })
			);
			await saved.waitFor();

			state.apiCalls = [];
			await page.reload({ waitUntil: "domcontentloaded" });
			await page.waitForLoadState("networkidle");
			await saved.waitFor();
			const lookups = state.apiCalls.filter((call) =>
				call.startsWith("GET /api/library/saves/check")
			);
			assert.equal(lookups.length, 1, lookups.join(", "));
		} finally {
			await page.context().close();
		}
	});

	for (const how of ["key", "button"]) {
		it(`search on a phone opens results with the ${how}`, {
			timeout: 120_000,
		}, async () => {
			resetMockState();
			const page = await pageForRole("user", PHONE);
			try {
				await page.goto(`${webUrl}/`, { waitUntil: "domcontentloaded" });
				await page.waitForLoadState("networkidle");
				await page
					.locator("nav button", { hasText: "Search" })
					.locator("visible=true")
					.first()
					.tap();
				const box = page.getByRole("searchbox", { name: "Search" });
				await box.waitFor();
				await box.fill("agents");
				if (how === "key") {
					await box.press("Enter");
				} else {
					await page.locator("[data-slot=search-submit]").tap();
				}
				await page.waitForURL(
					(url) =>
						url.pathname === "/search" && url.searchParams.get("q") === "agents"
				);
			} finally {
				await page.context().close();
			}
		});
	}
});
