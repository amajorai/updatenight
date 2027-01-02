// Nothing written in a composer is lost: a post, a reply and a comment are
// back after a reload, and Save draft keeps a post in the account, where the
// Drafts list opens and deletes it (issue #294). On a phone (390 by 844) that
// list is a bottom drawer of at most half the screen.
//
// Run: node --test --test-force-exit apps/web/e2e/composer-drafts.browser.mjs
// With DRAFT_SHOTS=<folder> it also saves a screenshot of each open list.

import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import {
	nextOutput,
	pageErrors,
	pageForRole,
	startBrowserFixture,
	stopBrowserFixture,
	webUrl,
} from "./admin-workflows.fixture.mjs";
import { resetMockState } from "./admin-workflows.mock-events.mjs";
import { waitForMockState } from "./admin-workflows.page-helpers.mjs";
import { seedPublicProfile } from "./admin-workflows.seeds.mjs";
import { state } from "./admin-workflows.state.mjs";

const SHOTS = process.env.DRAFT_SHOTS;
if (SHOTS) {
	mkdirSync(SHOTS, { recursive: true });
}

const POST_ID = "c0ffee000000000000000001";
const PHONE = {
	hasTouch: true,
	isMobile: true,
	viewport: { height: 844, width: 390 },
};
/** The dock of the feed, and of every page where it writes replies. */
const FEED_DOCK = "#compose";
const REPLY_DOCK = "#reply";
const POPOVER = "[data-slot=popover-content]";
const DRAWER = "[data-slot=drawer-content]";
const DRAFT_KEY = "un:draft:v1:";
/** What React says when it stops, in a development and in a built site. */
const TOO_MANY_UPDATES = /Maximum update depth|#185/;

/** Runs a test on a page of its own, and says what the page saw if it fails. */
async function onPage(options, run) {
	const page = await pageForRole("user", options);
	page.setDefaultTimeout(20_000);
	// The first visit of a page also builds it.
	page.setDefaultNavigationTimeout(120_000);
	try {
		await run(page);
	} catch (error) {
		console.error(
			`url=${page.url()}\nerrors=${pageErrors.get(page).join(" | ")}\n${nextOutput.slice(-3000)}`
		);
		throw error;
	} finally {
		await page.context().close();
	}
}

/** The editor of the dock, once a press on the resting pill opened it. */
async function openDock(page, dockId) {
	const dock = page.locator(dockId);
	const pill = dock.getByRole("button").first();
	await pill.waitFor();
	// A press before the page is live does nothing, so press until it opens.
	const deadline = Date.now() + 60_000;
	while ((await dock.getByRole("tab").count()) === 0) {
		assert.ok(Date.now() < deadline, `${dockId} did not open`);
		await pill.click({ timeout: 5000 }).catch(() => undefined);
		await page.waitForTimeout(300);
	}
	const editor = dock.locator("[contenteditable=true]");
	await editor.waitFor({ timeout: 60_000 });
	return editor;
}

async function hasText(locator, text) {
	await locator.filter({ hasText: text }).first().waitFor();
}

async function write(page, dockId, text) {
	const editor = await openDock(page, dockId);
	await editor.click();
	await editor.pressSequentially(text);
	await hasText(editor, text);
	return editor;
}

/** Waits until this browser keeps the words, as it does while typing. */
async function kept(page, text) {
	await page.waitForFunction(
		([prefix, words]) =>
			Object.entries(localStorage).some(
				([key, value]) => key.startsWith(prefix) && value.includes(words)
			),
		[DRAFT_KEY, text]
	);
}

/** Types, reloads, and finds the words again: on the pill and in the box. */
async function survivesReload(page, dockId, path, text) {
	await page.goto(`${webUrl}${path}`, { waitUntil: "load" });
	await write(page, dockId, text);
	await kept(page, text);
	await page.reload({ waitUntil: "load" });
	await hasText(page.locator(dockId), text);
	await hasText(await openDock(page, dockId), text);
}

async function saveDraft(page, text) {
	const count = state.postDrafts.length;
	await write(page, FEED_DOCK, text);
	await page.getByRole("button", { name: "Save draft" }).click();
	await waitForMockState(
		`the draft "${text}"`,
		() => state.postDrafts.length === count + 1
	);
	// Saved, so the dock folds and the box is empty again.
	const dock = page.locator(FEED_DOCK);
	await dock.getByRole("tab").first().waitFor({ state: "hidden" });
	assert.equal((await dock.innerText()).includes(text), false);
}

async function openDrafts(page, surface) {
	await openDock(page, FEED_DOCK);
	await page
		.locator(FEED_DOCK)
		.getByRole("button", { exact: true, name: "Drafts" })
		.click();
	const list = page.locator(surface).filter({ hasText: "Drafts" });
	await list.getByRole("listitem").first().waitFor();
	return list;
}

/** Save two, open one, delete the other and post the one that is open. */
async function saveOpenDeletePost(page, surface, label) {
	await page.goto(`${webUrl}/`, { waitUntil: "load" });
	await saveDraft(page, "The older draft");
	await saveDraft(page, "The newer draft");

	const list = await openDrafts(page, surface);
	const rows = list.getByRole("listitem");
	const words = await rows.allInnerTexts();
	assert.equal(words.length, 2);
	assert.ok(words[0].includes("The newer draft"), "newest first");
	assert.ok(words[1].includes("The older draft"));
	if (surface === DRAWER) {
		// Let the drawer slide in before measuring it.
		await page.waitForTimeout(900);
		const box = await list.boundingBox();
		assert.ok(
			box.height <= PHONE.viewport.height / 2 + 1,
			`${Math.round(box.height)}px is taller than half the screen`
		);
	}
	if (SHOTS) {
		await page.screenshot({ path: join(SHOTS, `${label}.png`) });
	}

	await rows.getByRole("button", { name: "The older draft" }).first().click();
	await list.waitFor({ state: "hidden" });
	const editor = page.locator(`${FEED_DOCK} [contenteditable=true]`);
	await hasText(editor, "The older draft");

	const again = await openDrafts(page, surface);
	await again
		.getByRole("button", { name: "Delete draft: The newer draft" })
		.click();
	await waitForMockState(
		"the draft to be deleted",
		() => state.postDrafts.length === 1
	);
	assert.equal(state.postDrafts[0].markdown, "The older draft");
	await page.keyboard.press("Escape");
	await again.waitFor({ state: "hidden" });

	await hasText(editor, "The older draft");
	await page
		.locator(FEED_DOCK)
		.getByRole("tabpanel")
		.getByRole("button", { exact: true, name: "Post" })
		.click();
	await waitForMockState(
		"the post to be sent",
		() => state.communityPosts.length === 1
	);
	assert.equal(state.communityPosts[0].body, "The older draft");
	// Posted, so its draft is gone.
	assert.deepEqual(state.postDrafts, []);
}

describe("composer drafts", { concurrency: 1 }, () => {
	before(startBrowserFixture, { timeout: 180_000 });
	after(stopBrowserFixture);
	beforeEach(() => {
		resetMockState();
		state.publicProfile = {
			...seedPublicProfile,
			skills: [...seedPublicProfile.skills],
		};
	});

	const TIMEOUT = { timeout: 240_000 };

	it("a post is back after a reload, with its kind", TIMEOUT, async () => {
		await onPage({}, async (page) => {
			await page.goto(`${webUrl}/`, { waitUntil: "load" });
			await write(page, FEED_DOCK, "Half a post");
			const kind = page.getByRole("combobox", { name: "Kind of post" });
			await kind.click();
			await page.getByRole("option", { name: "Open discussion" }).click();
			await hasText(kind, "Open discussion");
			await kept(page, '"kind":"discussion"');
			await page.reload({ waitUntil: "load" });
			await hasText(page.locator(FEED_DOCK), "Half a post");
			await hasText(await openDock(page, FEED_DOCK), "Half a post");
			await hasText(kind, "Open discussion");
		});
	});

	it("a reply to a post is back after a reload", TIMEOUT, async () => {
		state.communityPosts = [
			{
				author: { handle: "regression-builder", name: "Regression Builder" },
				body: "A post to answer",
				createdAt: new Date().toISOString(),
				id: POST_ID,
				likeCount: 0,
				liked: false,
				replyCount: 0,
				replyToId: null,
				rootId: null,
				tags: [],
				target: null,
				type: "build-update",
			},
		];
		await onPage({}, async (page) => {
			await survivesReload(
				page,
				REPLY_DOCK,
				`/posts/${POST_ID}`,
				"Half a reply"
			);
			// Replies have no Drafts list: the box itself keeps them.
			const save = page.getByRole("button", { name: "Save draft" });
			assert.equal(await save.count(), 0);
		});
	});

	it("a comment on a catalog entry is back", TIMEOUT, async () => {
		await onPage({}, async (page) => {
			await survivesReload(
				page,
				REPLY_DOCK,
				"/mcp/example-mcp",
				"Half a comment"
			);
		});
	});

	it("saves, opens, deletes and posts on a desktop", TIMEOUT, async () => {
		await onPage({}, (page) => saveOpenDeletePost(page, POPOVER, "desktop"));
	});

	it("does the same on a phone, in a bottom drawer", TIMEOUT, async () => {
		await onPage(PHONE, (page) => saveOpenDeletePost(page, DRAWER, "phone"));
	});

	it("very fast letters all stay, without an error", TIMEOUT, async () => {
		// React stops after 50 updates in a row (#709). Each letter here comes
		// before the page had time to draw the one before it.
		const text = "Typed by a script or a held key. ".repeat(5).trim();
		await onPage({}, async (page) => {
			await page.goto(`${webUrl}/`, { waitUntil: "load" });
			const editor = await openDock(page, FEED_DOCK);
			await editor.click();
			const keys = await page.context().newCDPSession(page);
			await Promise.all(
				[...text].flatMap((key) => [
					keys.send("Input.dispatchKeyEvent", {
						key,
						text: key,
						type: "keyDown",
					}),
					keys.send("Input.dispatchKeyEvent", { key, type: "keyUp" }),
				])
			);
			await hasText(editor, text);
			const stopped = pageErrors
				.get(page)
				.filter((error) => TOO_MANY_UPDATES.test(error));
			assert.deepEqual(stopped, []);
		});
	});

	it("a failed post keeps its draft, on any device", TIMEOUT, async () => {
		await onPage({}, async (page) => {
			await page.goto(`${webUrl}/`, { waitUntil: "load" });
			await saveDraft(page, "A post that fails");
			const list = await openDrafts(page, POPOVER);
			await list
				.getByRole("button", { name: "A post that fails" })
				.first()
				.click();
			await list.waitFor({ state: "hidden" });
			await page.route("**/api/community/feed", (route) =>
				route.request().method() === "POST" ? route.abort() : route.continue()
			);
			await page
				.locator(FEED_DOCK)
				.getByRole("tabpanel")
				.getByRole("button", { exact: true, name: "Post" })
				.click();
			await page.locator("[data-sonner-toast][data-type=error]").waitFor();
			await hasText(
				page.locator(`${FEED_DOCK} [contenteditable=true]`),
				"A post that fails"
			);
			assert.equal(state.postDrafts.length, 1);
		});
		await onPage(PHONE, async (page) => {
			await page.goto(`${webUrl}/`, { waitUntil: "load" });
			await hasText(await openDrafts(page, DRAWER), "A post that fails");
		});
	});
});
