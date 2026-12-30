// The one floating composer (#253): Post or Reply, Search and AI in the same
// dock on the feed, on a thread and under a story or a tool. The model is made
// up (feature-composer.outside.mjs).

import assert from "node:assert/strict";
import { ANSWER } from "./feature-composer.outside.mjs";
import {
	editorOf,
	FEED,
	openDock,
	REPLY,
	said,
	send,
	write,
} from "./feature-dock.steps.mjs";
import { mongo } from "./real-site.stack.mjs";

export const switches = { OPENCODE_API_KEY: "made-up-for-the-test" };

const tab = (dock, name) => dock.getByRole("tab", { exact: true, name });
const box = (dock) => dock.getByRole("combobox", { name: /^Search posts/ });
const results = (page) => page.getByRole("listbox", { name: "Search results" });
const ask = (dock) => dock.locator("[data-ask]");
const chat = (page) =>
	page.getByRole("dialog", { exact: true, name: "Ask Update Night" });
const folded = (dock) =>
	dock.getByRole("tab").first().waitFor({ state: "detached" });
const LONG =
	"The reader now goes through a whole night of agent runs at once and marks every step that failed, with the tool that was called and what came back from it. ";

/** Every write is cleared, so that the next view starts with the same page. */
const forget = (words) =>
	mongo(
		`db.communityposts.deleteMany({ body: { $regex: ${JSON.stringify(words)} } })`
	);

const typed = (page, words) => page.keyboard.insertText(words);

export const scenes = [
	{
		as: "ada",
		name: "modes",
		play: async ({ open, page, shot }) => {
			await open("/");
			const dock = page.locator(FEED);
			await dock.getByRole("button").first().waitFor();
			await page.waitForTimeout(1500);
			await shot("1-resting");
			// The key does nothing before the page is live.
			for (let tries = 0; tries < 30; tries++) {
				if (await tab(dock, "Post").count()) {
					break;
				}
				await page.keyboard.press("/");
				await page.waitForTimeout(500);
			}
			await tab(dock, "Post").waitFor();
			await editorOf(dock).waitFor();
			await shot("2-post");
			// Tab in an empty box goes round the modes, and back with Shift.
			await editorOf(dock).focus();
			await page.keyboard.press("Tab");
			await box(dock).waitFor();
			await shot("3-search-empty");
			await page.keyboard.press("Tab");
			await ask(dock).waitFor();
			await shot("4-ai");
			await page.keyboard.press("Shift+Tab");
			await box(dock).waitFor();
			await page.waitForTimeout(300);
			await typed(page, "reader");
			await results(page).waitFor();
			await shot("5-results");
			// The words come along to the other tabs.
			await tab(dock, "AI").click();
			assert.equal(await ask(dock).inputValue(), "reader");
			await tab(dock, "Post").click();
			await editorOf(dock).filter({ hasText: "reader" }).waitFor();
			await tab(dock, "Post").focus();
			await page.keyboard.press("ArrowRight");
			await box(dock).waitFor();
			assert.equal(await box(dock).inputValue(), "reader");
			await box(dock).focus();
			await results(page).waitFor();
			await page.keyboard.press("ArrowDown");
			await page.keyboard.press("ArrowDown");
			await shot("6-by-arrow-keys");
			// Escape: first the results, then the dock, and the pill has the focus.
			await page.keyboard.press("Escape");
			await results(page).waitFor({ state: "hidden" });
			await page.keyboard.press("Escape");
			await folded(dock);
			await page.waitForFunction(
				(id) => document.querySelector(id)?.contains(document.activeElement),
				FEED
			);
			await shot("7-folded");
		},
	},
	{
		as: "ada",
		name: "search",
		play: async ({ open, page, shot }) => {
			await open("/");
			const dock = await openDock(page);
			await tab(dock, "Search").click();
			await box(dock).fill("qwxzvbn");
			await page.getByText(/^No matches for/).waitFor();
			await shot("1-no-matches");
			await dock.getByRole("button", { name: "Clear the search" }).click();
			await box(dock).fill("harbour");
			await results(page).waitFor();
			await shot("2-people-and-projects");
			await results(page)
				.getByRole("option", { name: /^See all results/ })
				.scrollIntoViewIfNeeded();
			await shot("3-the-last-row");
			await box(dock).press("ArrowDown");
			await box(dock).press("Enter");
			await page.waitForURL((url) => url.pathname !== "/");
			await shot("4-opened");
			await page.goBack();
			await page.waitForURL((url) => url.pathname === "/");
			await openDock(page);
			await tab(dock, "Search").click();
			await box(dock).fill("reader");
			await box(dock).press("Enter");
			await page.waitForURL(/q=reader/);
			await shot("5-all-results");
		},
	},
	{
		as: "ada",
		context: { serviceWorkers: "block" },
		expected: ["quick-search"],
		name: "search-fails",
		play: async ({ open, page, shot }) => {
			let status = 500;
			await page.route(/quick-search/, async (route) => {
				if (status === 0) {
					await new Promise((resolve) => setTimeout(resolve, 6000));
					return route.fallback().catch(() => null);
				}
				return route.fulfill({
					body: JSON.stringify({
						error: "Too many searches. Try again in 1 minute.",
					}),
					contentType: "application/json",
					headers: {
						"access-control-allow-credentials": "true",
						"access-control-allow-origin": new URL(page.url()).origin,
					},
					status,
				});
			});
			await open("/");
			const dock = await openDock(page);
			await tab(dock, "Search").click();
			await box(dock).fill("reader");
			await page.getByText("Search is not working right now").waitFor();
			await shot("1-search-failed");
			status = 429;
			await box(dock).fill("reader two");
			await page.getByText("Too many searches").waitFor();
			await shot("2-search-limit");
			status = 0;
			await box(dock).fill("slow reader");
			await page.waitForTimeout(500);
			await shot("3-search-slow");
		},
	},
	{
		as: "ada",
		name: "post",
		play: async ({ open, page, shot, stamp, view }) => {
			const phone = view.width < 640;
			const pill = (label) =>
				phone
					? dock.getByRole("button", { name: `${label}: ` })
					: dock.getByRole("combobox", { name: label });
			const choices = page.getByRole(phone ? "menuitemradio" : "option");
			const words = `A post from the dock, ${stamp}.`;
			await open("/");
			let dock = await write(page, words);
			await shot("1-typed");
			await pill("Kind of post").click();
			await choices.first().waitFor();
			await shot("2-kind-of-post");
			await choices.filter({ hasText: "discussion" }).click();
			await choices.first().waitFor({ state: "hidden" });
			// The row stays after a pick.
			await page.waitForTimeout(800);
			await pill("Kind of post").filter({ hasText: "discussion" }).waitFor();
			await pill("Attach a project").click();
			await choices.nth(1).waitFor();
			await shot("3-attach-a-project");
			await choices.nth(1).click();
			await choices.first().waitFor({ state: "hidden" });
			await editorOf(dock).click();
			await page.keyboard.press("ControlOrMeta+a");
			await typed(page, LONG.repeat(11));
			await dock.getByText(/\/ 2000$/).waitFor();
			await shot("4-near-the-limit");
			await editorOf(dock).focus();
			await page.keyboard.press("ControlOrMeta+a");
			await typed(page, LONG.repeat(14));
			await dock.getByText(/^2[1-9]\d\d \/ 2000$/).waitFor();
			assert.equal(
				await dock
					.getByRole("button", { exact: true, name: "Post" })
					.isDisabled(),
				true
			);
			await shot("5-too-long");
			await page.keyboard.press("ControlOrMeta+a");
			await typed(page, words);
			await dock.getByRole("button", { name: "Save draft" }).click();
			await folded(dock);
			await shot("6-draft-saved");
			dock = await openDock(page);
			await editorOf(dock).waitFor();
			await page.waitForTimeout(1000);
			await dock.getByRole("button", { exact: true, name: "Drafts" }).click();
			const draft = page.getByRole("button", {
				name: `Delete draft: ${words}`,
			});
			await draft.waitFor();
			await shot("7-drafts");
			await page
				.getByRole("listitem")
				.filter({ has: draft })
				.getByRole("button")
				.first()
				.click();
			await editorOf(dock).filter({ hasText: words }).waitFor();
			await send(dock);
			await said(page, "Posted");
			await folded(dock);
			await page
				.getByRole("article")
				.filter({ hasText: words })
				.first()
				.waitFor();
			await shot("8-posted");
			forget("^A post from the dock");
		},
	},
	{
		as: "ada",
		name: "drafts-at-once",
		play: async ({ open, page, shot }) => {
			await open("/");
			const dock = await openDock(page);
			// The press must not be lost when the box has the cursor.
			await editorOf(dock).focus();
			await page.waitForTimeout(500);
			await dock.getByRole("button", { exact: true, name: "Drafts" }).click();
			const list = page.getByText("Your article drafts");
			await list.waitFor();
			await shot("drafts-empty");
			await page.keyboard.press("Escape");
			await list.waitFor({ state: "hidden" });
		},
	},
	{
		as: "ada",
		context: { serviceWorkers: "block" },
		expected: ["/community/feed"],
		name: "post-fails",
		play: async ({ open, page, shot, stamp }) => {
			await open("/");
			const words = `This one does not go through, ${stamp}.`;
			const dock = await write(page, words);
			await page.route(/\/api\/community\/feed$/, (route) =>
				route.request().method() === "POST" ? route.abort() : route.fallback()
			);
			await send(dock);
			await page.locator("[data-sonner-toast]").first().waitFor();
			await shot("post-failed");
			await editorOf(dock).filter({ hasText: words }).waitFor();
			await dock.getByRole("button", { name: "Cancel" }).click();
			await folded(dock);
		},
	},
	{
		as: "bo",
		name: "thread",
		play: async ({ open, page, shot, site, stamp }) => {
			const words = `Which log did you try first, ${stamp}?`;
			await open(`/posts/${site.post}`);
			await page.waitForTimeout(1000);
			await shot("1-thread-resting", { fullPage: true });
			const dock = page.locator(REPLY);
			await dock.getByRole("button").first().waitFor();
			await page
				.getByRole("list", { exact: true, name: "Replies" })
				.getByRole("link", { name: /open the thread$/ })
				.last()
				.click();
			await editorOf(dock).waitFor();
			await dock.getByText(/^Replying to @/).waitFor();
			await shot("2-replying-to");
			await dock.getByRole("button", { name: /^Stop replying to/ }).click();
			await editorOf(dock).click();
			await editorOf(dock).pressSequentially(words);
			await tab(dock, "Search").click();
			await page.waitForTimeout(800);
			await shot("3-thread-search");
			await tab(dock, "Reply").click();
			await editorOf(dock).filter({ hasText: words }).click();
			// By keyboard alone.
			await page.keyboard.press("ControlOrMeta+Enter");
			await said(page, "Reply posted");
			await page
				.getByRole("list", { exact: true, name: "Replies" })
				.getByText(words, { exact: true })
				.waitFor();
			await shot("4-reply-sent");
			forget("^Which log did you try first");
		},
	},
	{
		as: "bo",
		name: "items",
		play: async ({ open, page, shot, site, stamp }) => {
			for (const [name, address] of [
				["story", `/news/${site.news}`],
				["mcp", `/mcp/${site.catalog.entries.mcp.slug}`],
				["tool", `/tools/${site.catalog.entries.tool.slug}`],
			]) {
				const words = `What I think of the ${name}, ${stamp}.`;
				await open(address);
				await page.locator(REPLY).getByRole("button").first().waitFor();
				await page.waitForTimeout(600);
				await shot(`${name}-1-resting`);
				const dock = await write(page, words, REPLY);
				await shot(`${name}-2-writing`);
				await send(dock, "Reply");
				await said(page, "Reply posted");
				const sent = page.getByText(words).filter({ visible: true }).first();
				await sent.evaluate((node) => node.scrollIntoView({ block: "center" }));
				await shot(`${name}-3-sent`);
			}
			forget("^What I think of the");
		},
	},
	{
		as: "ada",
		name: "ask",
		play: async ({ open, page, shot, stamp, view }) => {
			await open("/");
			const dock = await openDock(page);
			await tab(dock, "AI").click();
			await ask(dock).fill(`${LONG.repeat(3)}Does that work, ${stamp}?`);
			await shot("1-long-question");
			await ask(dock).fill(`Does the reader work, ${stamp}?`);
			await ask(dock).press("Enter");
			await chat(page).waitFor();
			await chat(page).getByText(ANSWER).waitFor();
			await shot("2-answer");
			if (view.width < 500) {
				await page.goBack();
			} else {
				await chat(page).getByRole("textbox").last().focus();
				await page.keyboard.press("Escape");
			}
			await chat(page).waitFor({ state: "hidden" });
			assert.equal(new URL(page.url()).pathname, "/");
			await folded(dock);
			await shot("3-after");
		},
	},
	{
		name: "visitor",
		play: async ({ open, page, shot, site }) => {
			// The feed has no composer for a visitor, a thread asks to sign in.
			await open("/");
			assert.equal(await page.locator(FEED).count(), 0);
			await open(`/posts/${site.post}`);
			await page
				.locator(REPLY)
				.getByText(/^Sign in to reply to @/)
				.waitFor();
			await shot("thread");
			await page
				.locator(REPLY)
				.getByRole("link", { name: "Sign in" })
				.first()
				.click();
			await page.waitForURL(/\/login\?redirect=/);
		},
	},
	{
		as: "blank",
		expected: ["/community/feed"],
		name: "no-profile",
		play: async ({ open, page, shot }) => {
			await open("/");
			const dock = await write(page, "My first post");
			await shot("1-typed");
			await send(dock);
			await page
				.getByRole("dialog")
				.filter({ hasText: "Create your profile" })
				.waitFor();
			await shot("2-sent-to-the-profile");
		},
	},
];
