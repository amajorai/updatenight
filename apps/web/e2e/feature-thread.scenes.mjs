// A thread after something in it changed: your own reply deleted (#413, #414,
// #415), a post above reported (#417), the page of a deleted post (#416), more
// replies than one page (#412), and replies that do not load (#418, #419).

import assert from "node:assert/strict";
import { said } from "./feature-dock.steps.mjs";
import { mongo } from "./real-site.stack.mjs";

const DELETED = "This post was deleted.";
const HIDDEN = "This post isn't available.";
const MANY = 45;

/** Routes made up here are only seen without the site's service worker. */
const NO_WORKER = { serviceWorkers: "block" };

/** The post of `id` as the page shows it. */
const postOf = (page, id) => page.locator(`article[data-post-id="${id}"]`);
const list = (page) => page.getByRole("list", { name: "Replies" });
const heading = (page) => page.locator("#replies-title");

async function write(person, body, more) {
	const made = await person.call("POST", "/community/feed", { body, ...more });
	assert.ok(made?.id, `"${body}" was not saved`);
	return made.id;
}

/** Presses a row of the "..." menu of one post. */
async function choose(page, id, name) {
	await postOf(page, id)
		.getByRole("button", { name: /^More for / })
		.first()
		.click();
	await page
		.getByRole("menuitem", { name })
		.or(page.getByRole("dialog").getByRole("button", { name }))
		.first()
		.click();
}

async function remove(page, id) {
	await choose(page, id, "Delete reply");
	await page
		.getByRole("dialog")
		.getByRole("button", { exact: true, name: "Delete" })
		.click();
	await postOf(page, id).waitFor({ state: "detached" });
}

const countIs = (page, words) =>
	page.waitForFunction(
		(want) =>
			document.querySelector("#replies-title")?.textContent.trim() === want,
		words
	);

/** Direct replies of a post, written straight into the database. */
function addReplies(postId, replyId, count) {
	mongo(`
		const one = db.communityposts.findOne({ _id: new ObjectId("${replyId}") });
		const rows = Array.from({ length: ${count} }, (_, at) => ({
			...one, _id: new ObjectId(), body: "Reply number " + (at + 1),
			createdAt: new Date(one.createdAt.getTime() - (at + 1) * 60000),
		}));
		db.communityposts.insertMany(rows);
		db.communityposts.updateOne(
			{ _id: new ObjectId("${postId}") }, { $inc: { replyCount: ${count} } });
	`);
}

export const scenes = [
	{
		as: "ada",
		name: "delete-own-replies",
		play: async ({ open, page, shot, site, stamp }) => {
			const { ada, bo } = site.people;
			const root = await write(bo, `What do you read at night? ${stamp}`, {
				type: "discussion",
			});
			const mine = await write(ada, "Logs, mostly.", { replyToId: root });
			const answer = await write(bo, "Which ones?", { replyToId: mine });
			const alone = await write(ada, "And the news.", { replyToId: root });
			await open(`/posts/${root}`);
			await countIs(page, "Replies3");

			await remove(page, mine);
			await list(page).getByText(DELETED).waitFor();
			assert.ok(await postOf(page, answer).isVisible(), "the answer went too");
			await countIs(page, "Replies2");
			await said(page, "Reply deleted");
			await shot("answered-reply-deleted");

			await remove(page, alone);
			await countIs(page, "Replies1");
			assert.equal(await list(page).getByText(DELETED).count(), 1);

			// The page the router kept is from before: nothing comes back.
			await postOf(page, answer)
				.getByText("Which ones?", { exact: true })
				.click();
			await page.waitForURL(`**/posts/${answer}`);
			await page.goBack();
			await postOf(page, answer).waitFor();
			await countIs(page, "Replies1");
			assert.equal(await postOf(page, alone).count(), 0);
			assert.equal(await list(page).getByText(DELETED).count(), 1);
			await shot("after-back");
		},
	},
	{
		as: "cy",
		name: "report-above",
		play: async ({ open, page, shot, site, stamp }) => {
			const { ada, bo } = site.people;
			const root = await write(bo, `Who tests on a phone? ${stamp}`, {
				type: "discussion",
			});
			const above = await write(ada, "Buy my course.", { replyToId: root });
			const answer = await write(bo, "Please do not.", { replyToId: above });
			await open(`/posts/${answer}`);
			await choose(page, above, "Report reply");
			const dialog = page.getByRole("dialog");
			await dialog.getByText("Spam", { exact: true }).click();
			await dialog.getByRole("button", { exact: true, name: "Report" }).click();
			await page.getByText(HIDDEN).waitFor();
			assert.equal(await page.getByText(DELETED).count(), 0);
			await shot("reported");
			await open(`/posts/${answer}`);
			await page.getByText(HIDDEN).waitFor();
			assert.equal(await page.getByText("Buy my course.").count(), 0);
			assert.ok(await postOf(page, root).isVisible());
			await open(`/posts/${root}`);
			assert.equal(await postOf(page, above).count(), 0);
		},
	},
	{
		as: "cy",
		name: "deleted-post",
		play: async ({ open, page, shot, site, stamp }) => {
			const { ada, bo } = site.people;
			const root = await write(ada, `Soon gone. ${stamp}`, {
				type: "discussion",
			});
			const reply = await write(bo, "I liked it.", { replyToId: root });
			await ada.call("DELETE", `/community/posts/${root}`);
			await open(`/posts/${root}`);
			await page.getByText(DELETED).waitFor();
			assert.match(await page.title(), /^Deleted post/);
			assert.equal(await page.locator("#reply").count(), 0);
			await shot("deleted-post");
			await postOf(page, reply)
				.getByRole("link", { name: /repl/i })
				.first()
				.click();
			await page.waitForURL(`**/posts/${reply}*`);
			await page.locator("#reply").waitFor();
		},
	},
	{
		as: "bo",
		name: "many-replies",
		play: async ({ open, page, shot, site, stamp }) => {
			const { ada, bo } = site.people;
			const root = await write(bo, `One line each, please. ${stamp}`, {
				type: "discussion",
			});
			const first = await write(ada, "The first line.", { replyToId: root });
			addReplies(root, first, MANY - 1);
			await open(`/posts/${root}?sort=newest`);
			await list(page).waitFor();
			// Everything moves on by one while the page is open.
			await write(ada, "One that came later.", { replyToId: root });
			const rows = list(page).locator("> li");
			const more = page.getByRole("button", { name: /^View \d+ more repl/ });
			for (let had = await rows.count(); had < MANY; ) {
				await more.last().click();
				await page.waitForFunction(
					(before) =>
						document.querySelectorAll('ol[aria-label="Replies"] > li').length >
						before,
					had
				);
				had = await rows.count();
			}
			assert.equal(await rows.count(), MANY);
			await more.first().waitFor({ state: "detached" });
			await rows.last().scrollIntoViewIfNeeded();
			await shot("last-reply");
		},
	},
	{
		as: "bo",
		context: NO_WORKER,
		expected: ["ERR_FAILED"],
		name: "sort-fails",
		play: async ({ open, page, shot, site, stamp }) => {
			const { ada, bo } = site.people;
			const root = await write(ada, `Two answers. ${stamp}`, {
				type: "discussion",
			});
			await write(bo, "One.", { replyToId: root });
			await write(bo, "Two.", { replyToId: root });
			await open(`/posts/${root}`);
			let down = true;
			await page.route(/\/replies\?.*sort=newest/, (route) =>
				down ? route.abort() : route.continue()
			);
			await page.getByRole("link", { exact: true, name: "Newest" }).click();
			await page.getByText("Could not sort the replies.").waitFor();
			assert.equal(await list(page).count(), 0);
			await shot("sort-failed");
			down = false;
			await page.getByRole("button", { name: "Try again" }).click();
			await list(page).getByText("Two.", { exact: true }).waitFor();
			await shot("sorted-again");
		},
	},
	{
		as: "bo",
		name: "story-replies-fail",
		play: async ({ open, page, shot, site }) => {
			// A row the database cannot sort makes the request fail.
			mongo(`db.communityposts.insertOne({
				authorHandle: "ada", authorName: "Ada", body: "Broken", createdAt: new Date(),
				likedBy: "broken", status: "published", type: "reply",
				target: { itemId: "${site.news}", itemType: "news" },
			})`);
			try {
				await open(`/news/${site.news}`);
				const failed = page.getByText("Could not load the replies");
				await failed.scrollIntoViewIfNeeded();
				await shot("story-failed");
			} finally {
				mongo('db.communityposts.deleteMany({ likedBy: "broken" })');
			}
			await page.getByRole("button", { name: "Retry" }).click();
			await heading(page).waitFor();
			await page.getByText("A reply to a story.").first().waitFor();
			await shot("story-retried");
		},
	},
];
