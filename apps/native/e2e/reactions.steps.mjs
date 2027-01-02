// The emoji reactions under a post, step by step in the browser.

import assert from "node:assert/strict";
import { it } from "node:test";
import { openNativePage, seedPost } from "./native-workflows.fixture.mjs";
import { ownPost, reactionPost } from "./reactions.fixture.mjs";

const TOUCH_SIZE = 44;
const EDGE = 8;
/** Longer than the hold that opens the reactions. */
const AFTER_HOLD_MS = 700;

const button = (page, name) => page.getByRole("button", { exact: true, name });

/** What was sent to a route of the API, in order. */
function sent(fixture, pathname) {
	return fixture.requests
		.filter((one) => one.pathname === pathname && one.method !== "OPTIONS")
		.map((one) => one.payload);
}

/** The screen shows a reaction before it is sent, so this waits for it. */
async function sentAll(fixture, pathname, expected) {
	for (let i = 0; i < 50 && sent(fixture, pathname).length < expected.length; i++) {
		await new Promise((done) => setTimeout(done, 100));
	}
	assert.deepEqual(sent(fixture, pathname), expected);
}

async function pressDown(page, target) {
	const box = await target.boundingBox();
	assert.ok(box, "the button should be on the screen");
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	return { box, x, y };
}

async function pick(page, words, name) {
	await button(page, "Add reaction").click();
	await button(page, "More emoji").click();
	await page.getByPlaceholder("Search emoji").fill(words);
	await button(page, name).click();
	await page.getByPlaceholder("Search emoji").waitFor({ state: "detached" });
}

async function withPage(options, steps) {
	const opened = await openNativePage(options);
	try {
		await steps(opened);
		assert.deepEqual(opened.pageErrors, []);
	} finally {
		await opened.context.close();
	}
}

/** Adds the reaction tests to the suite that calls it. */
export function reactionSteps() {
	it("likes a post with a tap, and opens the reactions with a hold", () =>
		withPage(
			{ posts: [reactionPost], signedIn: true },
			async ({ fixture, page }) => {
				const likes = `/api/community/feed/${reactionPost.id}/like`;
				await button(page, "Like this post").click();
				const heart = button(page, "Unlike: Like this post");
				await heart.waitFor();
				assert.equal(await button(page, "More emoji").count(), 0);

				// A finger that moves away does nothing at all.
				const from = await pressDown(page, heart);
				await page.mouse.move(from.x + 14, from.y, { steps: 3 });
				await page.waitForTimeout(AFTER_HOLD_MS);
				await page.mouse.up();
				assert.equal(await button(page, "More emoji").count(), 0);
				assert.equal(sent(fixture, likes).length, 1);

				const { box } = await pressDown(page, heart);
				await button(page, "More emoji").waitFor();
				await page.mouse.up();
				await page.waitForTimeout(AFTER_HOLD_MS);
				assert.equal(sent(fixture, likes).length, 1, "a hold is not a like");

				const first = await button(page, "Take back your like").boundingBox();
				const last = await button(page, "More emoji").boundingBox();
				for (const one of [first, last]) {
					assert.equal(Math.round(one.width), TOUCH_SIZE);
					assert.equal(Math.round(one.height), TOUCH_SIZE);
					assert.ok(one.y + one.height <= box.y, "it is above the heart");
				}
				assert.ok(first.x >= EDGE && last.x + last.width <= 390 - EDGE);

				await button(page, "React with 🔥").click();
				await button(page, "🔥, 3 reactions").waitFor();
				await button(page, "More emoji").waitFor({ state: "detached" });
				await page.reload({ waitUntil: "domcontentloaded" });
				await button(page, "🔥, 3 reactions").click();
				await button(page, "🔥, 2 reactions").waitFor();
				await sentAll(
					fixture,
					`/api/community/feed/${reactionPost.id}/reactions`,
					[
						{ emoji: "🔥", on: true },
						{ emoji: "🔥", on: false },
					],
				);
				assert.equal(new URL(page.url()).pathname, "/");
			},
		));

	it("finds any emoji, keeps the skin tone, and takes a heart as the like", () =>
		withPage(
			{ posts: [reactionPost], signedIn: true },
			async ({ fixture, page }) => {
				await button(page, "Add reaction").click();
				await button(page, "More emoji").click();
				const search = page.getByPlaceholder("Search emoji");
				await search.waitFor();
				const top = await page.getByRole("heading", { name: "Add reaction" }).boundingBox();
				assert.ok(top.y >= 844 / 2, "the picker takes half the screen");
				await search.fill("zzzz");
				await page.getByText("No emoji found.", { exact: true }).waitFor();
				await search.fill("");
				await button(page, "Skin tone").click();
				await button(page, "Medium").click();
				await search.fill("thumbs up");
				await button(page, "thumbs up").click();
				await button(page, "👍🏽, 1 reaction").waitFor();

				await pick(page, "avocado", "avocado");
				await button(page, "🥑, 1 reaction").waitFor();

				await button(page, "Add reaction").click();
				await button(page, "More emoji").click();
				await button(page, "Recently used").waitFor();
				await button(page, "Close").click();

				await pick(page, "red heart", "red heart");
				await button(page, "Unlike: Like this post").waitFor();
				await sentAll(
					fixture,
					`/api/community/feed/${reactionPost.id}/reactions`,
					[
						{ emoji: "👍🏽", on: true },
						{ emoji: "🥑", on: true },
					],
				);
			},
		));

	it("names who reacted, and lets the author turn reactions off and on", () =>
		withPage(
			{ posts: [ownPost, seedPost], signedIn: true },
			async ({ fixture, page }) => {
				const chip = button(page, "🔥, 2 reactions");
				await chip.waitFor();
				await pressDown(page, chip);
				await page.getByText("@lin", { exact: true }).waitFor();
				await page.mouse.up();
				await page.getByText("And 1 other", { exact: true }).waitFor();
				await button(page, "Close").click();
				await page.getByText("@lin", { exact: true }).waitFor({ state: "detached" });

				// The other post has reactions off, and the story never has them.
				assert.equal(await button(page, "Add reaction").count(), 1);
				await button(page, "Post options").click();
				const allow = page.getByRole("switch", { name: "Allow reactions" });
				await allow.click();
				await button(page, "Add reaction").waitFor({ state: "detached" });
				assert.equal(await chip.count(), 0);
				await allow.click();
				await chip.waitFor();
				await sentAll(
					fixture,
					`/api/community/posts/${ownPost.id}/allow-reactions`,
					[{ allow: false }, { allow: true }],
				);
				await button(page, "Close").click();

				await page.getByText(ownPost.body, { exact: true }).click();
				await page.waitForURL(new RegExp(`/post/${ownPost.id}$`));
				await button(page, "See who reacted").click();
				await page.getByText("@lin", { exact: true }).waitFor();
			},
		));

	it("sends a guest to sign in for a reaction", () =>
		withPage({ posts: [reactionPost] }, async ({ fixture, page }) => {
			await button(page, "Add reaction").click();
			await page.waitForURL(/\/sign-in/);
			assert.deepEqual(
				sent(fixture, `/api/community/feed/${reactionPost.id}/reactions`),
				[],
			);
		}));
}
