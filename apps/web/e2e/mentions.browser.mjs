// Writing an @mention never freezes the post box (issue #285): not while
// typing fast, opening and closing the @ list, picking by key or mouse,
// deleting into a mention, pasting one, writing Chinese through an IME,
// editing a post that has one, or resting on one. Every step has a time
// limit, and a limit for the renders, the page changes and the requests it may
// cause (page-watch.mjs), so an endless loop fails here whether it blocks the
// main thread or not.
//
// Run: node --test --test-force-exit apps/web/e2e/mentions.browser.mjs
// With WEB_E2E_BROWSER=webkit it runs in the engine of Safari.

import assert from "node:assert/strict";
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
import {
	ADA,
	answerPeople,
	GRACE,
	POST_ID,
	seedPost,
	takeEdits,
} from "./mentions.answers.mjs";
import { compose, pasteWords } from "./page-input.mjs";
import { watchPage, within } from "./page-watch.mjs";

const PHONE = {
	hasTouch: true,
	isMobile: true,
	viewport: { height: 844, width: 390 },
};
const FEED_DOCK = "#compose";
const REPLY_DOCK = "#reply";
const CARD = "[data-slot=hover-card-content]";
const DRAWER = "[data-slot=drawer-content]";
const ENDLESS = /update depth|too much recursion|call stack/i;
const MENU = /^More for .* post$/;
const LONG_TEXT = "Words that were here before the mention. ".repeat(40);

/** What a step may do at most. A loop passes these within a second. */
const PER_KEY = 14;
const typing = (keys) => ({
	changes: 400 + keys * 60,
	commits: 60 + keys * PER_KEY,
	gap: 3000,
	requests: 6 + Math.ceil(keys / 2),
});
const QUIET = { changes: 120, commits: 25, gap: 3000, requests: 2 };

/** Runs a test on a page of its own, which may be stuck when it ends. */
async function onPage(options, path, run) {
	const page = await pageForRole("user", options);
	page.setDefaultTimeout(20_000);
	// The first visit of a page also builds it.
	page.setDefaultNavigationTimeout(120_000);
	const watch = await watchPage(page);
	await answerPeople(page);
	try {
		await page.goto(`${webUrl}${path}`, { waitUntil: "load" });
		await run(page, watch);
		const errors = pageErrors.get(page).filter((error) => ENDLESS.test(error));
		assert.deepEqual(errors, []);
	} catch (error) {
		console.error(
			`url=${page.url()}\nerrors=${pageErrors.get(page).join(" | ")}\n${nextOutput.slice(-2000)}`
		);
		throw error;
	} finally {
		await within(10_000, "closing the page", page.context().close()).catch(
			(error) => console.error(error.message)
		);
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
	await editor.click();
	return editor;
}

/** The dialog, or the drawer on a phone, that edits the post of the page. */
async function openEdit(page) {
	const item = page
		.locator(`[role=menuitem], ${DRAWER} button`)
		.filter({ hasText: "Edit post" });
	const menu = page.getByRole("button", { name: MENU }).first();
	const deadline = Date.now() + 30_000;
	while (!(await item.isVisible())) {
		assert.ok(Date.now() < deadline, "the menu did not open");
		await menu.click({ timeout: 5000 }).catch(() => undefined);
		await page.waitForTimeout(700);
	}
	await item.click();
	const dialog = page.getByRole("dialog", { name: "Edit post" });
	await dialog.locator("[contenteditable=true]").waitFor();
	return dialog;
}

const listOf = (page) =>
	page.getByRole("listbox", { name: "People to mention" });
const optionOf = (page, name) =>
	listOf(page).getByRole("option").filter({ hasText: name });
const chips = (editor) => editor.locator("[data-mention]");

async function chipCount(editor, count) {
	const deadline = Date.now() + 10_000;
	while ((await chips(editor).count()) !== count) {
		assert.ok(
			Date.now() < deadline,
			`${await chips(editor).count()} mentions, not ${count}`
		);
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
}

/** Rests the mouse on a mention until its card shows, and then leaves it. */
async function restOn(page, mention) {
	const card = page.locator(CARD).filter({ hasText: "Ada Lovelace" });
	const { height, width } = page.viewportSize();
	// Not the left edge: the menu there opens and moves the mention away.
	const leave = () => page.mouse.move(width - 5, height / 2);
	const deadline = Date.now() + 15_000;
	// The mouse may come before the page is live, and then nothing opens.
	while (!(await card.isVisible())) {
		assert.ok(Date.now() < deadline, "the card did not open");
		await leave();
		await mention.hover();
		await page.waitForTimeout(1200);
	}
	await leave();
	await card.waitFor({ state: "hidden" });
}

/** Presses keys as a hand does: the editor reads a selection 100 ms late. */
async function pressCalmly(page, keys) {
	for (const key of keys) {
		await page.keyboard.press(key);
		await page.waitForTimeout(250);
	}
}

/** Types an @ and a few letters, and waits for the person in the list. */
async function find(page, letters, name) {
	await page.keyboard.type(letters);
	await optionOf(page, name).waitFor();
}

function send(page, dockId, button) {
	return page
		.locator(dockId)
		.getByRole("tabpanel")
		.getByRole("button", { exact: true, name: button })
		.click();
}

describe("mentions", { concurrency: 1 }, () => {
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

	it("stays quick while typing and opening the list", TIMEOUT, async () => {
		await onPage({}, "/", async (page, watch) => {
			const editor = await openDock(page, FEED_DOCK);
			await watch.step("a long text", typing(20), () =>
				page.keyboard.insertText(LONG_TEXT)
			);
			await watch.step("typing fast", typing(66), () =>
				page.keyboard.type(
					"mail me at me@example.com or not, @@ @. (@ada) and @nobody at all "
				)
			);
			await watch.step("the list opens", typing(3), async () => {
				await find(page, "@ad", "Ada Lovelace");
				await optionOf(page, "Adam Stone").waitFor();
			});
			const rows = await listOf(page).getByRole("option").allInnerTexts();
			assert.equal(rows.length, 2);
			for (const words of ["Ada Lovelace", "@ada", "Writes the first"]) {
				assert.ok(rows[0].includes(words), `no "${words}" in ${rows[0]}`);
			}
			// The first person is marked already, and shows a card as well.
			const card = page.getByRole("link", { name: "View profile" });
			assert.equal(await card.count(), 0, "no card before the mouse rests");
			await optionOf(page, "Ada Lovelace").hover();
			await card.waitFor();
			await page.mouse.move(1, 1);
			await watch.step("the open list rests", QUIET, () =>
				page.waitForTimeout(2000)
			);

			const before = watch.asked("/mentions").length;
			await watch.step("open and close ten times", typing(40), async () => {
				for (let at = 0; at < 10; at += 1) {
					await page.keyboard.press("Escape");
					await listOf(page).waitFor({ state: "hidden" });
					await page.keyboard.type(" @ad");
					await listOf(page).waitFor();
				}
			});
			const more = watch.asked("/mentions").length - before;
			assert.ok(more <= 24, `${more} requests for the same letters`);
			assert.equal(
				await chips(editor).count(),
				0,
				"nobody is mentioned until picked"
			);
			await page.keyboard.press("Escape");
			await watch.step("the closed list rests", QUIET, () =>
				page.waitForTimeout(2000)
			);
		});
	});

	it("picks, deletes, pastes and posts mentions", TIMEOUT, async () => {
		await onPage({}, "/", async (page, watch) => {
			const editor = await openDock(page, FEED_DOCK);
			await watch.step("pick by keyboard", typing(7), async () => {
				await find(page, "@ad", "Adam Stone");
				await page.keyboard.press("ArrowDown");
				await page.keyboard.press("ArrowUp");
				await page.keyboard.press("Enter");
				await chipCount(editor, 1);
				await listOf(page).waitFor({ state: "hidden" });
			});
			await watch.step("pick by mouse", typing(7), async () => {
				await page.keyboard.type("and ");
				await find(page, "@gr", "Grace Hopper");
				await optionOf(page, "Grace Hopper").click();
				await chipCount(editor, 2);
			});
			await watch.step("delete into a mention", typing(14), async () => {
				await page.keyboard.type("x");
				for (let at = 0; at < 3; at += 1) {
					await page.keyboard.press("Backspace");
				}
				await chipCount(editor, 1);
				await page.keyboard.press("ArrowLeft");
				await page.keyboard.press("ArrowRight");
				await page.keyboard.type(" so ");
			});
			await watch.step("paste a mention", typing(6), async () => {
				await pasteWords(editor, `hi ${GRACE} there`);
				await chipCount(editor, 2);
				await page.keyboard.type(" ok");
			});
			await watch.step("rest on a mention", typing(4), () =>
				restOn(page, chips(editor).first())
			);
			await watch.step("nothing goes on after it", QUIET, () =>
				page.waitForTimeout(2000)
			);
			const cards = watch.asked("/people/ada").length;
			assert.ok(cards <= 2, `${cards} requests for one card`);

			await send(page, FEED_DOCK, "Post");
			await waitForMockState(
				"the post to be sent",
				() => state.communityPosts.length === 1
			);
			const { body } = state.communityPosts[0];
			assert.equal(
				body.replace(/\s+/g, " "),
				`${ADA} and so hi ${GRACE} there ok`
			);
		});
	});

	it("copies a mention with the keyboard", TIMEOUT, async () => {
		await onPage({}, "/", async (page, watch) => {
			const editor = await openDock(page, FEED_DOCK);
			await find(page, "@ad", "Ada Lovelace");
			await page.keyboard.press("Tab");
			await chipCount(editor, 1);
			await watch.step("copy and paste", typing(6), async () => {
				await pressCalmly(page, [
					"ControlOrMeta+a",
					"ControlOrMeta+c",
					"ArrowRight",
					"ControlOrMeta+v",
				]);
				await chipCount(editor, 2);
			});
			await watch.step("delete them all", typing(3), async () => {
				await pressCalmly(page, ["ControlOrMeta+a", "Backspace"]);
				await chipCount(editor, 0);
			});
			await watch.step("pick inside a list", typing(12), async () => {
				await page.keyboard.type("- ");
				await find(page, "@gr", "Grace Hopper");
				await page.keyboard.press("Tab");
				await chipCount(editor, 1);
				await page.keyboard.type(" too");
				await editor.locator("li").filter({ hasText: "too" }).waitFor();
			});
		});
	});

	it("takes Chinese words from an input method", TIMEOUT, async () => {
		await onPage({}, "/", async (page, watch) => {
			const editor = await openDock(page, FEED_DOCK);
			await watch.step("Chinese words", typing(12), async () => {
				await compose(page, editor, ["n", "ni", "ni h", "ni hao"], "你好");
				await editor.filter({ hasText: "你好" }).waitFor();
			});
			await watch.step("a Chinese name", typing(12), async () => {
				await page.keyboard.type(" @");
				await listOf(page).waitFor();
				await compose(page, editor, ["l", "li"], "李");
				await optionOf(page, "李雷").waitFor();
				assert.equal(await chips(editor).count(), 0, "picked too early");
				await page.keyboard.press("Enter");
				await chipCount(editor, 1);
			});
			await watch.step("Chinese after a mention", typing(12), async () => {
				await compose(page, editor, ["x", "xie", "xie xie"], "谢谢");
				await editor.filter({ hasText: "谢谢" }).waitFor();
			});
			await watch.step("nothing goes on after it", QUIET, () =>
				page.waitForTimeout(1500)
			);
		});
	});

	it("opens, changes and sends words with old mentions", TIMEOUT, async () => {
		seedPost(`Thanks ${ADA} and @grace-h for the help`);
		await onPage({}, `/posts/${POST_ID}`, async (page, watch) => {
			// A saved post: resting on the mention opens the card, once.
			const mention = page.locator("main [data-mention=ada]").first();
			await watch.step("rest on a saved mention", typing(8), () =>
				restOn(page, mention.getByText("@Ada Lovelace"))
			);
			await page.getByText("and @grace-h for the help").first().waitFor();

			let editor = await openDock(page, REPLY_DOCK);
			await pasteWords(editor, `Yes ${ADA} is right`);
			await chipCount(editor, 1);
			await page.waitForFunction(() =>
				Object.values(localStorage).some((value) =>
					value.includes("user://ada")
				)
			);
			await page.reload({ waitUntil: "load" });
			editor = await openDock(page, REPLY_DOCK);
			await chipCount(editor, 1);
			await watch.step("change words with a mention", typing(12), async () => {
				await pressCalmly(page, ["ControlOrMeta+End"]);
				await page.keyboard.type(" and ");
				await find(page, "@gr", "Grace Hopper");
				await page.keyboard.press("Enter");
				await chipCount(editor, 2);
			});
			await send(page, REPLY_DOCK, "Reply");
			await waitForMockState(
				"the reply to be sent",
				() => state.communityReplies.length === 1
			);
			assert.equal(
				state.communityReplies[0].body,
				`Yes ${ADA} is right and ${GRACE}`
			);
		});
	});

	for (const [where, options] of [
		["dialog", {}],
		["drawer of a phone", PHONE],
	]) {
		it(`keeps mentions in the edit ${where}`, TIMEOUT, async () => {
			seedPost(`Thanks ${ADA} for the help`);
			await onPage(options, `/posts/${POST_ID}`, async (page, watch) => {
				await takeEdits(page);
				const dialog = await openEdit(page);
				const editor = dialog.locator("[contenteditable=true]");
				await chipCount(editor, 1);
				await watch.step("write inside a mention", typing(16), async () => {
					// A press on the mention puts the cursor behind it.
					const chip = chips(editor).first();
					await (options.hasTouch ? chip.tap() : chip.click());
					await page.waitForTimeout(250);
					await page.keyboard.type("!?");
					await editor.filter({ hasText: "!?" }).waitFor();
					// The arrow keys go through it, and words typed there stay.
					await pressCalmly(page, new Array(3).fill("ArrowLeft"));
					await page.keyboard.type("+");
					await editor.filter({ hasText: "+" }).waitFor();
					await pressCalmly(page, ["Backspace"]);
				});
				await watch.step("add one more", typing(16), async () => {
					await pressCalmly(page, ["ControlOrMeta+End"]);
					await find(page, " @gr", "Grace Hopper");
					// Escape closes the list and not the words around it.
					await page.keyboard.press("Escape");
					await listOf(page).waitFor({ state: "hidden" });
					await pressCalmly(page, new Array(3).fill("Backspace"));
					await find(page, "and @gr", "Grace Hopper");
					const option = optionOf(page, "Grace Hopper");
					await (options.hasTouch ? option.tap() : option.click());
					await chipCount(editor, 2);
				});
				await dialog.getByRole("button", { name: "Save" }).click();
				await dialog.waitFor({ state: "hidden" });
				assert.equal(
					state.communityPosts[0].body,
					`Thanks ${ADA}!? for the help and ${GRACE}`
				);
				await page.locator("main [data-mention=grace-h]").first().waitFor();
			});
		});
	}

	it("works with a thumb: list and bottom drawer", TIMEOUT, async () => {
		seedPost(`Thanks ${ADA} for the help`);
		await onPage(PHONE, "/", async (page, watch) => {
			const mention = page.locator("main [data-mention=ada]").first();
			await mention.waitFor();
			const drawer = page.locator(DRAWER).filter({ hasText: "Ada Lovelace" });
			// What the page asks for while it loads is not the work of a tap.
			await watch.settled();
			await watch.step("tap a mention", typing(8), async () => {
				// A tap before the page is live does nothing.
				const deadline = Date.now() + 15_000;
				while (!(await drawer.isVisible())) {
					assert.ok(Date.now() < deadline, "the drawer did not open");
					await mention.getByText("@Ada Lovelace").tap();
					await page.waitForTimeout(500);
				}
				await drawer.getByText("View profile").waitFor();
				await page.waitForTimeout(900);
			});
			const box = await drawer.boundingBox();
			assert.ok(
				box.height <= PHONE.viewport.height / 2 + 1,
				`${Math.round(box.height)}px is taller than half the screen`
			);
			await watch.step("the open drawer rests", QUIET, () =>
				page.waitForTimeout(1500)
			);
			await page.keyboard.press("Escape");
			await drawer.waitFor({ state: "hidden" });

			const editor = await openDock(page, FEED_DOCK);
			await watch.step("pick with a tap", typing(7), async () => {
				await find(page, "@gr", "Grace Hopper");
				await optionOf(page, "Grace Hopper").tap();
				await chipCount(editor, 1);
			});
			await watch.step("nothing goes on after it", QUIET, () =>
				page.waitForTimeout(1500)
			);
		});
	});
});
