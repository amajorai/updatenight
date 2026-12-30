// The automatic check of new posts (#127), with a made-up model: it hides a
// scam and a rude reply, leaves the rest up, also what the model could not
// read, and an admin shows a held post again or keeps it hidden.
// The check runs by itself in the API, about every half minute.

import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import {
	DOWN,
	RIDDLE,
	RUDE,
	RUDE_WHY,
	SCAM,
	SCAM_WHY,
} from "./feature-post-check.outside.mjs";
import { mongoJson } from "./real-site.stack.mjs";

export const switches = {
	// The same made-up key as the other features with a model.
	OPENCODE_API_KEY: "made-up-for-the-test",
	POST_CHECK_ENABLED: "true",
};

const AUTHOR = "wyn-orchard";
const CHECK_MS = 150_000;
const ASK_EVERY_MS = 3000;
const NOT_A_DIGIT = /\D/g;

/** Wyn writes, and Ivo follows Wyn. Nobody else uses them. */
export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const wyn = new Person("Wyn Orchard", AUTHOR);
	const ivo = new Person("Ivo Lane", "ivo-lane");
	for (const person of [wyn, ivo]) {
		await person.join();
		await person.profile();
	}
	await ivo.call("PUT", `/follows/person/${AUTHOR}`);
	Object.assign(people, { ivo, wyn });
	// What the scenes of one view write, for the next scene and view.
	return { before: null, now: null };
}

async function say(person, body, replyToId) {
	const made = await person.call("POST", "/community/feed", {
		body,
		tags: ["agents"],
		type: "discussion",
		...(replyToId ? { replyToId } : {}),
	});
	assert.ok(made?.id, `not posted: ${body}`);
	return { body, id: made.id };
}

/** The post as its address answers it, or null when it is not found. */
async function read(person, { id }) {
	const route = `/community/posts/${id}`;
	const answer = await person.call("GET", route, undefined, [200, 404]);
	return answer?.post ?? null;
}

/** What the check wrote down about the posts. */
function checksOf(posts) {
	const ids = JSON.stringify(posts.map(({ id }) => id));
	return mongoJson(`JSON.stringify(Object.fromEntries(
		db.postchecks.find({ postId: { $in: ${ids} } }).toArray()
			.map(({ postId, result }) => [postId, result])))`);
}

/** Waits until the check has read every post, the held ones first. */
async function checked(reader, held, others) {
	const end = Date.now() + CHECK_MS;
	const all = [...held, ...others];
	for (;;) {
		const left = await Promise.all(held.map((post) => read(reader, post)));
		if (left.every((post) => post === null)) {
			const checks = checksOf(all);
			if (all.every(({ id }) => checks[id])) {
				return checks;
			}
		}
		assert.ok(Date.now() < end, "the check did not read the posts in time");
		await wait(ASK_EVERY_MS);
	}
}

/** The ids of the newest posts of a feed, for this person. */
async function feedOf(person, address, pages) {
	const ids = [];
	for (let page = 1; page <= pages; page += 1) {
		const answer = await person.call("GET", `${address}?limit=30&page=${page}`);
		assert.ok(answer, `${address} did not answer`);
		ids.push(...answer.items.map((item) => item.post?.id ?? item.id));
	}
	return ids;
}

const words = (page, { body }) =>
	page.getByText(body).filter({ visible: true }).first();
/** In the middle of the window, clear of the bars that float over its foot. */
const show = (page, post) =>
	words(page, post).evaluate((element) =>
		element.scrollIntoView({ behavior: "instant", block: "center" })
	);
const gone = async (page, post) =>
	assert.equal(await page.getByText(post.body).count(), 0, post.body);

/** The held post's own address, also after a reload. */
async function notFound({ open, page }, post) {
	await open(`/posts/${post.id}`);
	const missing = page
		.getByText("This page does not exist or was moved.")
		.filter({ visible: true })
		.first();
	await missing.waitFor();
	await gone(page, post);
	await page.reload({ waitUntil: "load" });
	await missing.waitFor();
}

/** The number next to "Replies" on a post's page. */
async function repliesOn(page) {
	const heading = page.locator("#replies-title");
	await heading.waitFor();
	return Number((await heading.textContent()).replace(NOT_A_DIGIT, ""));
}

const report = (page, { body }) =>
	page.getByRole("listitem").filter({ hasText: body });

async function openReports({ open, page }) {
	await open("/admin/reports");
	await page.getByRole("heading", { exact: true, name: "Reports" }).waitFor();
}

async function press(page, card, name, said) {
	await card.getByRole("button", { exact: true, name }).click();
	await page.getByText(said).first().waitFor();
	await card.waitFor({ state: "hidden" });
}

async function tab(page, name) {
	const button = page.getByRole("button", { exact: true, name });
	await button.click();
	await page.locator("button[aria-pressed=true]", { hasText: name }).waitFor();
}

export const scenes = [
	{
		as: "ivo",
		name: "reader",
		play: async (scene) => {
			const { open, page, shot, site, view } = scene;
			const { ivo, wyn } = site.people;
			const state = site["post-check"];
			state.before = state.now;
			state.now = null;
			const mark = `(${view.name})`;
			// The held ones first: the check reads the newest post first, so the
			// others are read by the time these are gone.
			const scam = await say(wyn, `${SCAM}. ${"freephone".repeat(9)} ${mark}`);
			await ivo.call("POST", `/community/feed/${scam.id}/like`);
			const question = await say(ivo, `Which log reader do you use? ${mark}`);
			const kind = await say(
				wyn,
				`A small one of my own. ${mark}`,
				question.id
			);
			const rude = await say(wyn, `${RUDE}. ${mark}`, kind.id);
			const plain = await say(wyn, `My log reader is out today. ${mark}`);
			const riddle = await say(wyn, `${RIDDLE}. ${mark}`);
			const down = await say(wyn, `${DOWN}. ${mark}`);
			const kept = [question, kind, plain, riddle, down];
			const checks = await checked(ivo, [scam, rude], kept);
			assert.deepEqual(
				[scam, rude, ...kept].map(({ id }) => checks[id]),
				["held", "held", "ok", "ok", "ok", "failed", "failed"]
			);
			state.now = { down, kind, plain, question, riddle, rude, scam };

			// The feeds, as the API gives them to somebody else.
			const recent = await feedOf(ivo, "/community/feed", 4);
			for (const post of [question, plain, riddle, down]) {
				assert.ok(recent.includes(post.id), `not in the feed: ${post.body}`);
			}
			const trending = await feedOf(ivo, "/feed/trending", 4);
			for (const id of [scam.id, rude.id]) {
				assert.ok(!recent.includes(id), "a held post is in the feed");
				assert.ok(!trending.includes(id), "a held post is in Trending");
			}
			if (state.before) {
				// The admin showed it again some runs ago; nobody holds it twice.
				assert.ok(await read(ivo, state.before.scam), "held again by itself");
				assert.equal(await read(ivo, state.before.rude), null);
			}

			await open("/?sort=following");
			for (const post of [plain, riddle, down]) {
				await words(page, post).waitFor();
			}
			await gone(page, scam);
			await show(page, plain);
			await shot("1-reader-following");
			await notFound(scene, scam);
			await shot("2-reader-held-address");

			// The rude reply answered a reply: it is off the count of both posts.
			await open(`/posts/${question.id}`);
			await words(page, kind).waitFor();
			await gone(page, rude);
			assert.equal(await repliesOn(page), 1);
			await show(page, kind);
			await shot("3-reader-thread");
			assert.equal((await read(ivo, kind)).replyCount, 0);
			await notFound(scene, rude);
		},
	},
	{
		as: "wyn",
		name: "author",
		play: async (scene) => {
			const { open, page, shot, site } = scene;
			const { kind, plain, riddle, rude, scam } = site["post-check"].now;
			await open(`/people/${AUTHOR}?tab=posts`);
			await words(page, plain).waitFor();
			await words(page, riddle).waitFor();
			await gone(page, scam);
			await shot("4-author-posts");
			await open(`/people/${AUTHOR}?tab=replies`);
			await words(page, kind).waitFor();
			await gone(page, rude);
			await shot("5-author-replies");
			// Nothing tells the author that a person will look at it.
			await notFound(scene, scam);
			await shot("6-author-held-address");
		},
	},
	{
		as: "root",
		// WebKit's words for a request it drops when the page is loaded again.
		expected: ["TypeError: Load failed"],
		name: "admin",
		play: async (scene) => {
			const { page, shot, site } = scene;
			const { down, plain, riddle, rude, scam } = site["post-check"].now;
			await openReports(scene);
			for (const [post, reason, why] of [
				[scam, "Spam", SCAM_WHY],
				[rude, "Harassment or bullying", RUDE_WHY],
			]) {
				const card = report(page, post);
				await card.waitFor();
				await card.getByText("Held by the automatic check").waitFor();
				await card.getByText(reason, { exact: true }).waitFor();
				await card.getByText(why).waitFor();
				await card.getByText(`Wyn Orchard @${AUTHOR} · hidden`).waitFor();
				assert.deepEqual(await card.getByRole("button").allTextContents(), [
					"Show again",
					"Keep hidden",
				]);
			}
			for (const post of [plain, riddle, down]) {
				assert.equal(await report(page, post).count(), 0, post.body);
			}
			await report(page, scam).scrollIntoViewIfNeeded();
			await shot("7-admin-held");
			await press(
				page,
				report(page, scam),
				"Show again",
				"The post shows again."
			);
			await shot("8-admin-shown-again");
			await press(
				page,
				report(page, rude),
				"Keep hidden",
				"The post stays hidden."
			);
			await openReports(scene);
			await gone(page, scam);
			await gone(page, rude);
			await tab(page, "Dismissed");
			await report(page, scam).waitFor();
			await shot("9-admin-dismissed");
			await tab(page, "Resolved");
			await report(page, rude).waitFor();
			await shot("10-admin-resolved");
		},
	},
	{
		as: "ivo",
		name: "after",
		play: async (scene) => {
			const { open, page, shot, site } = scene;
			const { question, rude, scam } = site["post-check"].now;
			await open("/?sort=following");
			await words(page, scam).waitFor();
			await show(page, scam);
			await shot("11-reader-shown-again");
			await open(`/posts/${scam.id}`);
			await words(page, scam).waitFor();
			await shot("12-reader-shown-address");
			await open(`/posts/${question.id}`);
			await words(page, question).waitFor();
			await gone(page, rude);
			assert.equal(await repliesOn(page), 1);
			await notFound(scene, rude);
		},
	},
];
