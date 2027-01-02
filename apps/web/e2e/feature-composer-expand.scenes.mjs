// The composer in a large dialog and back (#718): the words, the cursor, the
// photo and the kind of post stay, whichever way it goes.

import assert from "node:assert/strict";
import {
	editorOf,
	FEED,
	openDock,
	REPLY,
	said,
	send,
	write,
} from "./feature-dock.steps.mjs";
import { BUCKET, PHOTOS } from "./feature-photos.outside.mjs";
import { picture } from "./outside.picture.mjs";
import { mongo } from "./real-site.stack.mjs";

// The scenes of the photos turn the storage off for a moment.
export const alone = true;
export const switches = {
	OPENCODE_API_KEY: "made-up-for-the-test",
	R2_ACCESS_KEY_ID: "made-up",
	R2_ACCOUNT_ID: "made-up",
	R2_BUCKET: BUCKET,
	R2_PUBLIC_URL: PHOTOS,
	R2_SECRET_ACCESS_KEY: "made-up",
};

const IPAD = { height: 1180, width: 820 };
const KEY = "ControlOrMeta+Shift+KeyE";
const large = (page) =>
	page.locator("[data-composer-dialog]").filter({ visible: true });
const tab = (scope, name) => scope.getByRole("tab", { exact: true, name });
const strip = (scope) =>
	scope.getByRole("list", { name: "Photos in this post" });
const isPhone = (view) => view.width < 640;

/** In the page: the words of the box and where the cursor stands in them. */
const cursorIn = (page) =>
	page.evaluate(() => {
		const field = document.activeElement?.closest("[contenteditable=true]");
		const now = window.getSelection();
		if (!(field && now?.rangeCount)) {
			return null;
		}
		const before = document.createRange();
		before.selectNodeContents(field);
		before.setEnd(now.focusNode, now.focusOffset);
		return before.toString().replaceAll("\uFEFF", "");
	});

/**
 * Puts the cursor right behind the first letters, as a person does: the editor
 * hears of a move of the cursor a moment later.
 */
async function cursorBehind(page, letters) {
	await page.keyboard.press("ControlOrMeta+a");
	await page.waitForTimeout(300);
	await page.keyboard.press("ArrowLeft");
	await page.waitForTimeout(300);
	for (const _ of letters) {
		await page.keyboard.press("ArrowRight");
		await page.waitForTimeout(120);
	}
	await cursorAfter(page, letters);
}

/** Waits until the cursor is back in the words, right behind `before`. */
async function cursorAfter(page, before) {
	let found;
	for (let tries = 0; tries < 40; tries++) {
		found = await cursorIn(page);
		if (found === before) {
			return;
		}
		await page.waitForTimeout(100);
	}
	assert.equal(found, before, "the cursor is somewhere else");
}

async function expand(page, dock) {
	await dock.getByRole("button", { name: "Write in a larger box" }).click();
	await tab(large(page), "Search").waitFor();
	return large(page);
}

async function shrink(page, dock) {
	await large(page)
		.getByRole("button", { name: "Move back to the bottom" })
		.click();
	await large(page).waitFor({ state: "detached" });
	await tab(dock, "Search").waitFor();
}

/** The dialog stands in the middle; on a phone it is as high as the screen. */
async function rightPlace(page) {
	const screen = page.viewportSize();
	const box = await large(page).boundingBox();
	if (screen.width < 640) {
		assert.ok(box.height > screen.height * 0.85, `${box.height}px high`);
		return;
	}
	const left = box.x;
	const right = screen.width - box.x - box.width;
	const above = box.y;
	const below = screen.height - box.y - box.height;
	assert.ok(Math.abs(left - right) <= 2, `${left}px left, ${right}px right`);
	assert.ok(Math.abs(above - below) <= 2, `${above}px up, ${below}px below`);
}

const pillHasFocus = (page, id) =>
	page.waitForFunction(
		(dock) => {
			const { activeElement } = document;
			return (
				activeElement?.tagName === "BUTTON" &&
				Boolean(document.querySelector(dock)?.contains(activeElement))
			);
		},
		id,
		{ timeout: 5000 }
	);

const forget = (words) =>
	mongo(
		`db.communityposts.deleteMany({ body: { $regex: ${JSON.stringify(words)} } })`
	);

export const scenes = [
	{
		as: "ada",
		name: "half-a-post",
		play: async ({ open, page, shot, stamp, view }) => {
			const pill = (scope) =>
				isPhone(view)
					? scope.getByRole("button", { name: "Kind of post: " })
					: scope.getByRole("combobox", { name: "Kind of post" });
			await open("/");
			const dock = await write(page, `Half a post, ${stamp}`);
			await dock
				.locator("input[type=file]")
				.first()
				.setInputFiles([
					{
						buffer: picture(1200, 800, [90, 140, 220]),
						mimeType: "image/png",
						name: "reader.png",
					},
				]);
			await strip(dock).getByRole("listitem").first().waitFor();
			await dock.getByText("Uploading photos").waitFor({ state: "detached" });
			await pill(dock).click();
			const choices = page.getByRole(
				isPhone(view) ? "menuitemradio" : "option"
			);
			await choices.filter({ hasText: "discussion" }).click();
			await choices.first().waitFor({ state: "hidden" });
			await page.waitForTimeout(800);
			await editorOf(dock).click();
			await cursorBehind(page, "Half");
			await shot("1-at-the-bottom");

			const box = await expand(page, dock);
			await cursorAfter(page, "Half");
			await rightPlace(page);
			await page.keyboard.type(" of");
			await cursorAfter(page, "Half of");
			await strip(box).getByRole("listitem").first().waitFor();
			await pill(box).filter({ hasText: "discussion" }).waitFor();
			await shot("2-in-the-dialog");

			// An open list takes the first Escape, and the dialog stays.
			await pill(box).click();
			await choices.first().waitFor();
			await shot("3-a-list-on-top");
			await page.keyboard.press("Escape");
			await choices.first().waitFor({ state: "hidden" });
			await page.waitForTimeout(500);
			assert.ok(await large(page).count(), "Escape closed the dialog too");
			await editorOf(box).focus();

			await shrink(page, dock);
			await page.waitForTimeout(300);
			await editorOf(dock)
				.filter({ hasText: `Half of a post, ${stamp}` })
				.waitFor();
			await strip(dock).getByRole("listitem").first().waitFor();
			await pill(dock).filter({ hasText: "discussion" }).waitFor();
			// What was typed in the dialog can be taken back in the dock.
			await page.keyboard.press("ControlOrMeta+z");
			await editorOf(dock)
				.filter({ hasText: `Half a post, ${stamp}` })
				.waitFor();
			await shot("4-back-at-the-bottom");
			await send(dock);
			await said(page, "Posted");
			await page.getByText(`Half a post, ${stamp}`).first().waitFor();
			await shot("5-sent");
			forget(`Half a post, ${stamp}`);
		},
	},
	{
		as: "ada",
		name: "lists-in-the-dialog",
		play: async ({ open, page, shot, stamp }) => {
			await open("/");
			const dock = await write(page, `Lists, ${stamp} `);
			const box = await expand(page, dock);
			await cursorAfter(page, `Lists, ${stamp} `);

			const people = page.getByRole("listbox", { name: "People to mention" });
			const words = editorOf(box);
			await words.pressSequentially("@bo");
			await people.getByRole("option").first().waitFor();
			await shot("1-people");
			await page.keyboard.press("Escape");
			await people.waitFor({ state: "detached" });
			assert.ok(await large(page).count(), "Escape closed the dialog too");
			await words.pressSequentially("-");
			await words.pressSequentially(" @bo");
			await people.getByRole("option").first().click();
			await people.waitFor({ state: "detached" });
			await words.filter({ hasText: "Bo Harbour" }).waitFor();

			await box.getByRole("button", { name: "Add emoji" }).click();
			const search = page.getByPlaceholder("Search emoji");
			await search.fill("rocket");
			await page
				.getByRole("button", { name: /rocket/i })
				.first()
				.click();
			if (await search.isVisible()) {
				await page.keyboard.press("Escape");
			}
			await search.waitFor({ state: "hidden" });
			await words.filter({ hasText: "\u{1F680}" }).waitFor();
			assert.ok(await large(page).count(), "the emoji closed the dialog");

			const drafts = page.getByRole("link", { name: "Your article drafts" });
			await box.getByRole("button", { exact: true, name: "Drafts" }).click();
			await drafts.waitFor();
			await page.waitForTimeout(500);
			await shot("2-drafts");
			await page.keyboard.press("Escape");
			await drafts.waitFor({ state: "hidden" });
			await page.waitForTimeout(500);
			assert.ok(await large(page).count(), "Escape closed the dialog too");
			await box.getByRole("button", { name: "Cancel" }).click();
			await large(page).waitFor({ state: "detached" });
		},
	},
	{
		as: "ada",
		name: "close-and-open-again",
		play: async ({ open, page, shot, stamp, view }) => {
			const words = `Not done yet, ${stamp}`;
			await open("/");
			const dock = await write(page, words);
			await page.keyboard.press(KEY);
			await tab(large(page), "Search").waitFor();
			await cursorAfter(page, words);
			await page.keyboard.press(KEY);
			await large(page).waitFor({ state: "detached" });
			await cursorAfter(page, words);
			await page.keyboard.press(KEY);
			await tab(large(page), "Search").waitFor();
			await cursorAfter(page, words);

			await page.keyboard.press("Escape");
			await large(page).waitFor({ state: "detached" });
			await pillHasFocus(page, FEED);
			await dock.getByText(words).waitFor();
			await shot("1-closed-with-a-draft");

			// The pill opens the size that was used last, also on the next page.
			await page.keyboard.press("Enter");
			await tab(large(page), "Search").waitFor();
			await cursorAfter(page, words);
			await page.waitForTimeout(1500);
			await page.reload({ waitUntil: "load" });
			await dock.getByText(words).waitFor();
			await dock.getByRole("button").first().click();
			await tab(large(page), "Search").waitFor();
			await editorOf(large(page)).filter({ hasText: words }).waitFor();
			await cursorAfter(page, words);
			await rightPlace(page);

			if (isPhone(view)) {
				await page.goBack();
			} else {
				await page.mouse.click(8, 8);
			}
			await large(page).waitFor({ state: "detached" });
			await dock.getByText(words).waitFor();
			assert.equal(new URL(page.url()).pathname, "/");
			await dock.getByRole("button").first().click();
			await tab(large(page), "Search").waitFor();
			await large(page).getByRole("button", { name: "Cancel" }).click();
			await large(page).waitFor({ state: "detached" });
			await dock.getByText(words).waitFor({ state: "detached" });
		},
	},
	{
		as: "ada",
		name: "other-tabs",
		play: async ({ open, page, shot, view }) => {
			await open("/");
			const dock = await openDock(page);
			await tab(dock, "Search").click();
			await dock
				.getByRole("combobox", { name: /^Search posts/ })
				.fill("reader");
			const results = page.getByRole("listbox", { name: "Search results" });
			await results.waitFor();
			const box = await expand(page, dock);
			assert.equal(
				await box.getByRole("combobox", { name: /^Search posts/ }).inputValue(),
				"reader"
			);
			await results.waitFor();
			await shot("1-search");
			await page.keyboard.press("ArrowDown");
			await page.keyboard.press("Escape");
			await results.waitFor({ state: "hidden" });
			assert.ok(await large(page).count(), "Escape closed the dialog too");
			await tab(box, "AI").click();
			const question = box.locator("[data-ask]");
			assert.equal(await question.inputValue(), "reader");
			await question.fill("Which reader shows the steps that failed?");
			await shot("2-ai");
			await shrink(page, dock);
			assert.equal(
				await dock.locator("[data-ask]").inputValue(),
				"Which reader shows the steps that failed?"
			);
			await expand(page, dock);
			if (!isPhone(view)) {
				await large(page)
					.getByRole("button", { exact: true, name: "Close" })
					.click();
				await large(page).waitFor({ state: "detached" });
				await pillHasFocus(page, FEED);
			}
		},
	},
	{
		as: "ada",
		name: "a-reply",
		play: async ({ open, page, shot, site, stamp, view }) => {
			await open(`/posts/${site.post}`);
			const words = `A long answer, ${stamp}`;
			const dock = await write(page, words, REPLY);
			const box = await expand(page, dock);
			await cursorAfter(page, words);
			for (let line = 0; line < (isPhone(view) ? 22 : 30); line++) {
				await page.keyboard.press("Enter");
				await page.keyboard.insertText(`Line ${line + 1} of the answer.`);
			}
			await page.waitForTimeout(300);
			const room = await page.evaluate(() => {
				const field = document.activeElement;
				const edge = field?.closest(".overflow-y-auto");
				const line = window.getSelection()?.focusNode?.parentElement;
				return edge && line
					? edge.getBoundingClientRect().bottom -
							line.getBoundingClientRect().bottom
					: null;
			});
			const last = await page.evaluate(() => {
				const edge = document.activeElement?.closest(".overflow-y-auto");
				return edge
					? edge.scrollHeight - edge.clientHeight - edge.scrollTop < 2
					: false;
			});
			assert.ok(
				last || room >= 20,
				`the line that is typed is in the faded edge: ${room}px`
			);
			await shot("1-long");
			await send(box, "Reply");
			await said(page, "Reply posted");
			await large(page).waitFor({ state: "detached" });
			await pillHasFocus(page, REPLY);
			await shot("2-sent");
			forget(`A long answer, ${stamp}`);
		},
	},
	{
		as: "ada",
		name: "ipad",
		play: async ({ open, page, shot, stamp, view }) => {
			// The iPad is one size: once in light and once in dark is enough.
			if (isPhone(view)) {
				return;
			}
			await page.setViewportSize(IPAD);
			await open("/");
			const words = `On the iPad, ${stamp}`;
			const dock = await write(page, words);
			await shot("ipad-1-at-the-bottom");
			await expand(page, dock);
			await cursorAfter(page, words);
			await rightPlace(page);
			await shot("ipad-2-in-the-dialog");
			await shrink(page, dock);
			await cursorAfter(page, words);
			await dock.getByRole("button", { name: "Cancel" }).click();
		},
	},
];
