// What needs a moderator, a second person or an outage to be seen: a deleted
// reply whose answers are hidden (#584), what moderators do with the history of
// a post (#261), an emoji in a message (#692), a name with an accent apart from
// its letter (#676), and the feeds while the API is away (#618).

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { editorOf, openDock, row, said } from "./feature-dock.steps.mjs";
import {
	mongo,
	mongoJson,
	startApi,
	stopApi,
	WEB,
} from "./real-site.stack.mjs";

/** The API stops and starts again here, so no other feature plays beside it. */
export const alone = true;

/** Opens the picker of a text field, finds the rocket by name and adds it. */
async function pickRocket(page, place, look = async () => null) {
	await place.getByRole("button", { name: "Add emoji" }).first().click();
	const search = page.getByPlaceholder("Search emoji");
	await search.waitFor();
	await look();
	await search.fill("rocket");
	await page
		.getByRole("button", { name: /rocket/i })
		.first()
		.click();
	// It closes by itself. An Escape here could come after that, and fold the box.
	await search.waitFor({ state: "hidden" });
	// The cursor goes back to the text once the picker is gone.
	await page.waitForFunction(() =>
		document.activeElement?.matches("textarea, input, [contenteditable=true]")
	);
}

const DELETED = "This post was deleted.";
/** As the other features have it, so the page asks nothing that is off. */
const SWITCHES = {
	DIRECT_MESSAGES_ENABLED: "true",
	OUTSIDE: "true",
	SOCIAL_LINKS_ENABLED: "true",
	SOCIAL_LINKS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
};
const FEEDS = [
	"/rss.xml",
	"/feed.xml",
	"/news/feed.xml",
	"/news/atom.xml",
	"/news/feed.json",
	"/tools/feed.xml",
	"/llms-full.txt",
];
const HTTP_OK = 200;
const HTTP_UNAVAILABLE = 503;
/** "José" with the accent as a mark of its own, as some keyboards write it. */
const APART = "Jose\u0301 Harbour";

/** Faye, Oto and Ray only live here. */
export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const made = {
		faye: new Person("Faye Ferry", "faye-ferry"),
		oto: new Person("Oto Pier", "oto-pier"),
		ray: new Person("Ray Jetty", "ray-jetty"),
	};
	for (const person of Object.values(made)) {
		await person.join();
		await person.profile();
	}
	const { faye, oto } = made;
	await faye.call("PUT", `/follows/person/${oto.handle}`);
	await oto.call("PUT", `/follows/person/${faye.handle}`);
	// Nine people with the name in the middle, and one who starts with it.
	mongo(`
		const one = db.builderprofiles.findOne({ handle: "ray-jetty" });
		const add = (handle, displayName) => db.builderprofiles.insertOne({
			...one, _id: new ObjectId(), displayName, handle,
			userId: String(new ObjectId()),
		});
		for (let n = 1; n <= 9; n++) add("a" + n, "Ana Jos\\u00e9 " + n);
		add("zz-the-last-harbour", ${JSON.stringify(APART)});
	`);
	Object.assign(people, made);
}

const fresh = () => mongo("db.public_write_budgets.deleteMany({});");

const postOf = (page, id) => page.locator(`article[data-post-id="${id}"]`);

async function write(person, body, more) {
	const made = await person.call("POST", "/community/feed", { body, ...more });
	assert.ok(made?.id, `"${body}" was not saved`);
	return made.id;
}

async function choose(page, id, name) {
	await postOf(page, id)
		.getByRole("button", { name: /^More for / })
		.first()
		.click();
	await row(page, name).first().click();
}

const historyOf = (page) => page.getByRole("dialog", { name: "Edit history" });

export const scenes = [
	{
		as: "faye",
		name: "hidden-answer",
		play: async ({ open, page, shot, site, stamp }) => {
			fresh();
			const { faye, oto, ray, root } = site.people;
			const top = await write(faye, `Which pier is open? ${stamp}`, {
				type: "discussion",
			});
			const gone = await write(oto, "The long one.", { replyToId: top });
			const spam = await write(ray, "Cheap boats here.", { replyToId: gone });
			await oto.call("DELETE", `/community/posts/${gone}`);
			await open(`/posts/${top}`);
			await page.getByText(DELETED).waitFor();
			await shot("1-deleted-with-an-answer");

			await faye.call("POST", "/reports", {
				reason: "spam",
				targetId: spam,
				targetType: "post",
			});
			const hidden = await root.call("POST", "/admin/reports/resolve", {
				action: "hide",
				targetId: spam,
				targetType: "post",
			});
			assert.equal(hidden?.hidden, true, JSON.stringify(hidden));
			await open(`/posts/${top}`);
			await postOf(page, top).waitFor();
			assert.equal(await page.getByText(DELETED).count(), 0, "an empty row");
			assert.equal(await page.getByText("Cheap boats here.").count(), 0);
			await shot("2-answer-hidden");
			await open(`/posts/${gone}`);
			assert.equal(await page.getByText(DELETED).count(), 0, "an empty page");
			await shot("3-page-of-the-deleted-reply");

			await ray.call("DELETE", `/community/posts/${spam}`);
			await open(`/posts/${top}`);
			await postOf(page, top).waitFor();
			assert.equal(await page.getByText(DELETED).count(), 0, "the row is back");
		},
		// The page of a reply that is gone answers so.
		expected: ["404"],
	},
	{
		as: "root",
		name: "staff-history",
		play: async ({ open, page, shot, site, stamp }) => {
			fresh();
			const { faye, oto } = site.people;
			const first = `The ferry leaves at nine. ${stamp}`;
			const id = await write(oto, first, { type: "discussion" });
			// Written ten minutes ago, so a change is no quick fix.
			mongo(`db.communityposts.updateOne({ _id: new ObjectId("${id}") },
				{ $set: { createdAt: new Date(Date.now() - 600000) } });`);
			await oto.call("PATCH", `/community/posts/${id}`, {
				body: `The ferry leaves at ten. ${stamp}`,
				tags: [],
			});
			await open(`/posts/${id}`);
			await postOf(page, id)
				.getByText(/^Edited /)
				.first()
				.waitFor();

			await choose(page, id, "Edit history");
			const history = historyOf(page);
			await history.getByText("Current version").waitFor();
			await history.getByText("First version").waitFor();
			await shot("4-staff-history");
			await history
				.getByRole("button", { name: "Remove version" })
				.last()
				.click();
			await said(page, "Version removed");
			await history.getByText("a moderator removed it").waitFor();
			await shot("5-version-removed");

			await open(`/posts/${id}`);
			await choose(page, id, "Edit as moderator");
			const edit = page.getByRole("dialog");
			await edit
				.getByText("Everyone sees that a moderator edited it.")
				.waitFor();
			const words = edit.locator("[contenteditable=true]");
			await words.click();
			await page.keyboard.press("ControlOrMeta+a");
			await page.keyboard.insertText(`The ferry does not leave. ${stamp}`);
			await shot("6-edit-as-moderator");
			await edit.getByRole("button", { exact: true, name: "Save" }).click();
			await edit.waitFor({ state: "hidden" });
			await postOf(page, id)
				.getByText(/^Edited by a moderator/)
				.first()
				.waitFor();
			await choose(page, id, "Edit history");
			await history
				.getByText("because a moderator changed the text")
				.first()
				.waitFor();
			await shot("7-after-the-moderator");

			const log = mongoJson(`JSON.stringify(db.auditlogs
				.find({ targetId: /${id}/ }).toArray().map(({ action }) => action))`);
			assert.ok(log.includes("post.edit"), `the log has ${log}`);
			assert.ok(log.includes("post.version_remove"), `the log has ${log}`);
			// Somebody else never gets the words that were taken out.
			const seen = await faye.call("GET", `/community/posts/${id}/history`);
			assert.ok(!JSON.stringify(seen).includes("at nine"), "a member sees it");
			// Deleted: only moderators can still read it.
			await oto.call("DELETE", `/community/posts/${id}`);
			const staff = await site.people.root.call(
				"GET",
				`/admin/posts/${id}/history`
			);
			assert.equal(
				staff?.state,
				"deleted",
				JSON.stringify(staff)?.slice(0, 200)
			);
			assert.ok(JSON.stringify(staff).includes("at nine"));
			await faye.call(
				"GET",
				`/community/posts/${id}/history`,
				undefined,
				[404]
			);
		},
	},
	{
		as: "faye",
		name: "emoji-in-a-message",
		play: async ({ open, page, shot, site, view }) => {
			fresh();
			const sent = await site.people.oto.call(
				"POST",
				"/messages/conversations",
				{
					body: `Are you there? ${view.name}`,
					clientId: randomUUID(),
					handle: site.people.faye.handle,
				}
			);
			await open(`/messages/${sent.conversationId}`);
			const field = page.getByRole("textbox", { name: "Message Oto Pier" });
			await field.fill(`On my way home ${view.name}`);
			// The cursor goes in front of "home".
			await field.press("Home");
			for (const _letter of "On my way ") {
				await field.press("ArrowRight");
			}
			await pickRocket(page, page, () => shot("8-emoji-picker-in-a-message"));
			// What is typed next lands right behind the emoji.
			await page.keyboard.type("! ");
			const words = `On my way 🚀! home ${view.name}`;
			assert.equal(await field.inputValue(), words);
			await page.getByRole("button", { exact: true, name: "Send" }).click();
			await page.getByRole("log").getByText(words).waitFor();
			await shot("9-emoji-sent");
		},
	},
	{
		as: "faye",
		name: "emoji-inside-a-post",
		play: async ({ open, page, shot }) => {
			fresh();
			await open("/");
			const dock = await openDock(page);
			const editor = editorOf(dock);
			await editor.click();
			await editor.pressSequentially("Lift off today", { delay: 40 });
			for (const _letter of "today") {
				await page.keyboard.press("ArrowLeft");
			}
			await pickRocket(page, dock);
			await page.keyboard.type("! ");
			const words = (await editor.innerText()).replaceAll("\ufeff", "").trim();
			assert.equal(words, "Lift off 🚀! today");
			await shot("11-emoji-inside-a-post");
		},
	},
	{
		as: "faye",
		name: "accent-apart",
		play: async ({ open, page, shot }) => {
			fresh();
			await open("/");
			const dock = await openDock(page);
			await editorOf(dock).click();
			await editorOf(dock).pressSequentially("Hello @Jos\u00e9", { delay: 40 });
			const people = page.getByRole("listbox", { name: "People to mention" });
			await people.getByText("Ana Jos\u00e9").first().waitFor();
			await shot("10-people-to-mention");
			const top = await people.getByRole("option").first().textContent();
			assert.ok(
				top.normalize("NFC").includes("Jos\u00e9 Harbour"),
				`first is ${top}`
			);
		},
	},
	{
		name: "feeds-while-the-api-is-away",
		play: async ({ page }) => {
			const ask = async (address) => {
				const answer = await page.request.get(`${WEB}${address}`);
				const headers = answer.headers();
				return {
					address,
					cache: headers["cache-control"],
					length: (await answer.text()).length,
					retry: headers["retry-after"],
					status: answer.status(),
				};
			};
			const all = () => Promise.all(FEEDS.map(ask));
			for (const one of await all()) {
				assert.equal(one.status, HTTP_OK, JSON.stringify(one));
			}
			try {
				await stopApi();
				const away = await all();
				console.log(`feed-staff away ${JSON.stringify(away)}`);
				for (const one of away) {
					assert.equal(one.status, HTTP_UNAVAILABLE, JSON.stringify(one));
					assert.equal(one.retry, "300", JSON.stringify(one));
					assert.equal(one.cache, "no-store", JSON.stringify(one));
				}
			} finally {
				await startApi(SWITCHES);
			}
			for (const one of await all()) {
				assert.equal(one.status, HTTP_OK, JSON.stringify(one));
			}
		},
	},
];
