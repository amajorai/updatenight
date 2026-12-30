// The automatic check of long articles (#368), with a made-up model: it reads
// the text and not only the title, reads it again after a change and never
// twice without one, shows admins what it could not read, and waits without
// counting a try while the model is down.
// The check runs by itself in the API, about every half minute.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import {
	asks,
	MARK,
	outage,
	STRANGE,
	TRAP,
	TRAP_WHY,
	WAITING,
} from "./feature-post-check-articles.outside.mjs";
import { mongo, mongoJson } from "./real-site.stack.mjs";

export const switches = {
	// The same made-up key as the other features with a model.
	OPENCODE_API_KEY: "made-up-for-the-test",
	POST_CHECK_ENABLED: "true",
};

/** The check would read, and hold back the mails of, what others write. */
export const alone = true;

const FEATURE = "post-check-articles";
const CHECK_MS = 200_000;
const ASK_EVERY_MS = 3000;
/** Tries before the check gives a post up, and those of one HTTP request. */
const LAST_TRY = 5;
const HTTP_TRIES = 4;
/** What is sent of an article is shorter than this, with the words around. */
const MOST_CHARS = 14_000;
const SHOW_ALL = /^Show all \d+$/;
const FILL =
	"We read the logs of one small service for a month and wrote down what we saw. ";

/** Bram writes, and Ola reads. Nobody else uses them. */
export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const bram = new Person("Bram Holloway", "bram-holloway");
	const ola = new Person("Ola Finch", "ola-finch");
	for (const person of [bram, ola]) {
		await person.join();
		await person.profile();
	}
	Object.assign(people, { bram, ola });
	// What the first scene of a view writes, for the next one.
	return { now: null };
}

const newId = () => randomUUID().replaceAll("-", "").slice(0, 24);

async function publish(person, { id, title }, markdown) {
	const route = `/community/articles/${id}/publish`;
	const made = await person.call("POST", route, {
		cover: null,
		markdown,
		title,
	});
	assert.ok(made?.id, `not published: ${title}`);
}

async function say(person, body) {
	const made = await person.call("POST", "/community/feed", {
		body,
		tags: ["agents"],
		type: "discussion",
	});
	assert.ok(made?.id, `not posted: ${body}`);
	return { id: made.id, title: body };
}

/** What the check wrote down about the posts, by id. */
function checksOf(posts) {
	const ids = JSON.stringify(posts.map(({ id }) => id));
	return mongoJson(`JSON.stringify(Object.fromEntries(
		db.postchecks.find({ postId: { $in: ${ids} } }).toArray()
			.map(({ postId, result, tries }) => [postId, { result, tries }])))`);
}

async function until(done, words) {
	const end = Date.now() + CHECK_MS;
	while (!(await done())) {
		assert.ok(Date.now() < end, words);
		await wait(ASK_EVERY_MS);
	}
}

const askedAbout = ({ title }) => asks.filter((ask) => ask.includes(title));

/** The article's own address, also after a reload. */
async function notFound({ open, page }, { id, title }) {
	await open(`/articles/${id}`);
	const missing = page
		.getByText("This page does not exist or was moved.")
		.filter({ visible: true })
		.first();
	await missing.waitFor();
	await page.reload({ waitUntil: "load" });
	await missing.waitFor();
	assert.equal(await page.getByText(title).count(), 0, title);
}

const heading = (page, { title }) =>
	page.getByRole("heading", { exact: true, name: title }).first();

/** The box with what the check could not read, with all its rows. */
async function openUnread({ open, page }) {
	await open("/admin/reports");
	const box = page.getByRole("region", {
		name: "Not read by the automatic check",
	});
	await box.waitFor();
	const more = box.getByRole("button", { name: SHOW_ALL });
	if (await more.isVisible()) {
		await more.click();
	}
	return box;
}

const rowOf = (box, { title }) =>
	box.getByRole("article").filter({ hasText: title });

export const scenes = [
	{
		as: "ola",
		// WebKit's words for a request it drops when the page is loaded again.
		expected: ["TypeError: Load failed"],
		name: "reader",
		play: async (scene) => {
			const { open, page, shot, site, view } = scene;
			const { bram } = site.people;
			const named = (what) => ({
				id: newId(),
				title: `${MARK}, ${what} (${view.name})`,
			});
			// Longer than what is sent, with the bad words at its very end.
			const long = named("the long story");
			await publish(bram, long, `${FILL.repeat(300)}\n\n${TRAP}`);
			const calm = named("the calm story");
			await publish(bram, calm, FILL.repeat(20));
			const strange = named("the strange story");
			await publish(bram, strange, `${FILL.repeat(8)}\n\n${STRANGE}`);
			const short = await say(
				bram,
				`${MARK} in short. ${STRANGE}. ${view.name}`
			);
			const all = [long, calm, strange, short];
			let checks = {};
			await until(() => {
				checks = checksOf(all);
				return all.every(({ id }) => checks[id]);
			}, "the check did not read the articles in time");
			assert.deepEqual(
				all.map(({ id }) => checks[id].result),
				["held", "ok", "failed", "failed"]
			);
			await notFound(scene, long);
			await shot("1-reader-held-address");
			await open(`/articles/${calm.id}`);
			await heading(page, calm).waitFor();
			await shot("2-reader-article");

			// The title and the first words stay; only the text below changes.
			await publish(
				bram,
				calm,
				`${FILL.repeat(20)}\n\n${TRAP}\n\n${FILL.repeat(5)}`
			);
			const unread = [strange, short];
			const unreadIds = JSON.stringify(unread.map(({ id }) => id));
			await until(() => {
				// The tries between the first and the last take minutes.
				mongo(`db.postchecks.updateMany(
					{ postId: { $in: ${unreadIds} }, result: "failed", tries: { $lt: ${LAST_TRY - 1} } },
					{ $set: { tries: ${LAST_TRY - 1} } })`);
				checks = checksOf(all);
				return (
					checks[calm.id].result === "held" &&
					unread.every(({ id }) => checks[id].tries === LAST_TRY)
				);
			}, "the check did not read the changed article in time");
			await notFound(scene, calm);

			// No text is sent twice, and never the whole of a long one.
			assert.equal(askedAbout(long).length, 1);
			assert.equal(askedAbout(calm).length, 2);
			for (const ask of askedAbout(long)) {
				assert.ok(ask.length < MOST_CHARS, `${ask.length} characters sent`);
			}

			// What could not be read stays up.
			await open(`/articles/${strange.id}`);
			await heading(page, strange).waitFor();
			site[FEATURE].now = { calm, long, short, strange };
		},
	},
	{
		as: "root",
		expected: ["TypeError: Load failed"],
		name: "admin",
		play: async (scene) => {
			const { page, shot, site } = scene;
			const { calm, long, short, strange } = site[FEATURE].now;
			let box = await openUnread(scene);
			for (const [post, kind] of [
				[strange, "Article"],
				[short, "Post"],
			]) {
				const row = rowOf(box, post);
				await row
					.getByText(`${kind} by Bram Holloway @bram-holloway`)
					.waitFor();
				await row
					.getByText("The check tried several times and stopped.")
					.waitFor();
			}
			for (const post of [calm, long]) {
				assert.equal(await rowOf(box, post).count(), 0, post.title);
				// The articles that were held are in the reports, with the reason.
				const report = page
					.getByRole("listitem")
					.filter({ hasText: post.title });
				await report.getByText("Held by the automatic check").waitFor();
				await report.getByText(TRAP_WHY).waitFor();
			}
			await rowOf(box, strange).scrollIntoViewIfNeeded();
			await shot("3-admin-not-read");

			await rowOf(box, strange)
				.getByRole("button", { exact: true, name: "Keep it up" })
				.click();
			await page.getByText("The post stays up.").first().waitFor();
			await rowOf(box, strange).waitFor({ state: "hidden" });
			await rowOf(box, short)
				.getByRole("button", { exact: true, name: "Hide" })
				.click();
			await page.getByText("The post is hidden.").first().waitFor();
			await rowOf(box, short).waitFor({ state: "hidden" });
			await shot("4-admin-done");

			// After opening the page again both are still settled. A row of this
			// feature only: the box can hold posts of others, or be gone.
			await scene.open("/admin/reports");
			await page
				.getByRole("listitem")
				.filter({ hasText: calm.title })
				.waitFor();
			box = page.getByRole("region", {
				name: "Not read by the automatic check",
			});
			for (const post of [strange, short]) {
				assert.equal(await rowOf(box, post).count(), 0, post.title);
			}
			const { ola } = site.people;
			const read = ({ id }) =>
				ola.call("GET", `/community/posts/${id}`, undefined, [200, 404]);
			assert.ok((await read(strange))?.post, "the kept article is gone");
			assert.ok(!(await read(short))?.post, "the hidden post still shows");
		},
	},
	{
		as: "ola",
		name: "outage",
		play: async ({ open, page, site, view }) => {
			// Nothing to look at, and other checks wait meanwhile: once is enough.
			if (view.name !== "1440-light") {
				return;
			}
			Object.assign(outage, { on: true, probes: 0, refused: 0 });
			let post;
			try {
				post = await say(site.people.bram, `${WAITING}. ${view.name}`);
				await until(
					() => outage.refused >= HTTP_TRIES && outage.probes >= HTTP_TRIES,
					"the check did not find out that the model is down"
				);
				// The run is over by now, and holds nothing against the post.
				await wait(ASK_EVERY_MS);
				assert.deepEqual(checksOf([post]), {});
			} finally {
				outage.on = false;
			}
			await until(
				() => checksOf([post])[post.id]?.result === "ok",
				"the post was not read after the model came back"
			);
			await open(`/posts/${post.id}`);
			await page
				.getByText(post.title)
				.filter({ visible: true })
				.first()
				.waitFor();
		},
	},
];
