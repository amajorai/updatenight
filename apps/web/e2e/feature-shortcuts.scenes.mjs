// Keyboard shortcuts (#726): one list feeds the keys, the hints, the commands
// of Ctrl+K and the list behind "?". Here they are used the way a person does:
// through the feed, the news, the directory, an entry, the Library and the
// messages, while typing, behind a dialog and on a phone.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
	awake,
	choose,
	chosen,
	closeHelp,
	go,
	help,
	isInSight,
	listed,
	pathOf,
	rows,
	search,
	until,
} from "./feature-shortcuts.steps.mjs";
import { mongo, mongoJson } from "./real-site.stack.mjs";

/** Behind the site's service worker, WebKit asks the real network. */
const NO_WORKER = { serviceWorkers: "block" };

const POSTS = [
	"The oldest of my notes on keyboards.",
	"The one in the middle is about key caps.",
	"The newest of my notes is about a quiet switch.",
];
const TOOLS = ["Copper Lantern", "Copper Meadow", "Copper Orchard"];
const STORIES = [
	"Copper Lantern learns to dim",
	"Copper Meadow opens its gates",
	"Copper Orchard has a new harvest",
];

const slugOf = (name) => name.toLowerCase().replaceAll(" ", "-");

/** A made-up maker, its tools and stories about them. */
function addCatalog() {
	mongo(`
		const at = new Date(Date.now() - 20 * 86400000);
		const now = new Date();
		const brandId = db.brands.insertOne({
			name: "Copper Works", slug: "copper-works",
			website: "https://example.com", description: "Makes the tools of this look.",
			verified: true, createdAt: at, updatedAt: at,
		}).insertedId;
		for (const name of ${JSON.stringify(TOOLS)}) {
			db.entries.insertOne({
				kind: "tool", name, slug: name.toLowerCase().replaceAll(" ", "-"), brandId,
				tagline: "Keeps your hands on the keys",
				description: "A made-up entry of the test site.",
				homepageUrl: "https://example.com/copper",
				categories: ["Developer Tools"], tags: ["shortcuts"], pricing: "free",
				body: { overview: "It waits for keys.", keyFeatures: ["Keys"], gettingStarted: "Open it." },
				status: "published", source: { kind: "manual" }, viewCount: 0,
				publishedAt: at, sharedAt: now, createdAt: at, updatedAt: at,
			});
		}
		for (const title of ${JSON.stringify(STORIES)}) {
			db.news.insertOne({
				title, summary: "It now listens to the keyboard.",
				sourceKey: title, sourceName: "Example Notes",
				sourceUrl: "https://example.com/copper", source: { kind: "feed" },
				category: "update", status: "published", topics: ["agents"],
				createdAt: now, ingestedAt: now, postedAt: now, updatedAt: now,
			});
		}
	`);
}

/** Juno uses the keys; Tobin wrote the posts and a message. */
export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const juno = new Person("Juno Marlowe", "juno-marlowe");
	const tobin = new Person("Tobin Ashdown", "tobin-ashdown");
	for (const person of [juno, tobin]) {
		await person.join();
		await person.profile();
	}
	addCatalog();
	await juno.call("PUT", "/follows/person/tobin-ashdown");
	await tobin.call("PUT", "/follows/person/juno-marlowe");
	const posts = [];
	for (const body of POSTS) {
		const post = await tobin.call("POST", "/community/feed", {
			body,
			tags: ["agents"],
			type: "discussion",
		});
		posts.push(post?.id);
	}
	await tobin.call("POST", "/messages/conversations", {
		body: "Which switch do you like best?",
		clientId: randomUUID(),
		handle: juno.handle,
	});
	const userId = mongoJson(
		`JSON.stringify(String(db.user.findOne({ email: ${JSON.stringify(juno.email)} })._id))`
	);
	Object.assign(people, { marlowe: juno, tobin });
	return { posts, userId };
}

/** Nothing saved and nothing liked, as before the first view. */
function forget({ posts, userId }) {
	mongo(`
		db.saveditems.deleteMany({ userId: "${userId}" });
		db.saves.deleteMany({ userId: { $in: ["${userId}", new ObjectId("${userId}")] } });
		db.communityposts.updateMany(
			{ _id: { $in: ${JSON.stringify(posts)}.map((id) => new ObjectId(id)) } },
			{ $pull: { likedBy: "${userId}" } });
	`);
}

const SITE = ["help", "search", "write"];
const PLACES = [
	"go.account",
	"go.directory",
	"go.home",
	"go.insights",
	"go.launches",
	"go.messages",
	"go.news",
	"go.profile",
	"go.saved",
	"go.stacks",
];
/** In the menu only while there is enough to see there. */
const SOMETIMES = [
	"go.challenges",
	"go.jobs",
	"go.leaderboard",
	"go.people",
	"go.projects",
];
const LIST = ["list.arrows", "list.next", "list.open", "list.previous"];
const BAR = ["bar", "composer.mode", "composer.send", "composer.size"];

/** The pages of the issue, and exactly what works on each. */
const WORKS = [
	["feed", "/?sort=following", [...LIST, ...BAR, "item.like", "item.save"]],
	["news", "/news", [...LIST, "item.like", "item.save"]],
	["directory", "/directory", [...LIST, "item.save"]],
	["entry", `/tools/${slugOf(TOOLS[0])}`, [...LIST, ...BAR, "item.save"]],
	["library", "/library", [...LIST, "item.save"]],
	["messages", "/messages", LIST],
	["account", "/account", []],
];

export const scenes = [
	{
		as: "marlowe",
		context: NO_WORKER,
		name: "feed",
		play: async ({ open, page, quiet, shot, site }) => {
			const { posts, userId } = site.shortcuts;
			const { marlowe: juno } = site.people;
			forget({ posts, userId });
			await open("/?sort=following");
			await awake(page);
			const [oldest, middle, newest] = POSTS;
			await choose(page, "j", newest);
			await choose(page, "j", middle);
			await isInSight(page);
			await shot("feed-1-chosen");
			await choose(page, "ArrowDown", oldest);
			await isInSight(page);
			await choose(page, "ArrowUp", middle);
			await choose(page, "k", newest);
			await choose(page, "j", middle);

			// L and S act on the chosen post and on no other.
			await page.keyboard.press("l");
			await page.keyboard.press("s");
			await until("the server did not get the like and the save", async () => {
				const { items } = await juno.call("GET", "/library/items");
				const liked = mongoJson(
					`JSON.stringify(db.communityposts.find({ likedBy: "${userId}" }).toArray().map(({ _id }) => String(_id)))`
				);
				const now = [items.map(({ id }) => id), liked];
				return (
					JSON.stringify(now) === JSON.stringify([[posts[1]], [posts[1]]]) ||
					now
				);
			});
			assert.ok((await chosen(page))?.includes(middle), "the choice is gone");
			await shot("feed-2-liked-and-saved");

			// Enter opens it. There, the keys act on the post itself.
			await page.keyboard.press("Enter");
			await page.waitForURL(`**/posts/${posts[1]}**`);
			const heart = page
				.locator('main [data-key-action="like"]')
				.filter({ visible: true })
				.first();
			await until(
				"the post is not liked on its page",
				async () => (await heart.getAttribute("aria-pressed")) === "true"
			);
			await quiet();
			await page.keyboard.press("l");
			await until(
				"L did not take the like back",
				async () => (await heart.getAttribute("aria-pressed")) === "false"
			);
			await shot("feed-3-own-page");
			await quiet();
			await page.goBack();
			await page.waitForURL(/sort=following/);
			await rows(page).first().waitFor();
			await quiet();
			await choose(page, "j", "");
		},
	},
	{
		as: "marlowe",
		context: NO_WORKER,
		name: "typing",
		play: async ({ open, page, shot }) => {
			await open("/?sort=following");
			await awake(page);
			// "/" opens the bar, and there every letter is only a letter.
			await page.keyboard.press("/");
			const box = page.locator("textarea:focus, [contenteditable]:focus");
			await box.waitFor();
			await page.keyboard.type("gn jkls? c");
			await shot("typing-1-in-the-bar");
			assert.equal(pathOf(page), "/");
			assert.equal(await help(page).count(), 0, "? opened the list");
			assert.equal(
				await box.evaluate((one) => (one.value ?? one.textContent).trim()),
				"gn jkls? c"
			);
			for (let left = 0; left < 10; left++) {
				await page.keyboard.press("Backspace");
			}
			await page.keyboard.press("Escape");

			// Behind a dialog the keys of the page rest.
			await open("/?sort=following");
			await page.keyboard.press("?");
			await help(page).waitFor();
			await help(page).getByRole("heading").first().click();
			await page.keyboard.press("g");
			await page.keyboard.press("n");
			await page.keyboard.press("j");
			await page.waitForTimeout(600);
			assert.equal(pathOf(page), "/");
			assert.equal(await chosen(page), null);
			await closeHelp(page);
		},
	},
	{
		as: "marlowe",
		context: NO_WORKER,
		name: "go",
		play: async ({ open, page, quiet, shot }) => {
			await open("/");
			await awake(page);
			await go(page, "n", "/news");
			await quiet();
			await go(page, "d", "/directory");
			await quiet();
			await go(page, "b", "/library");
			await quiet();
			await go(page, "m", "/messages");
			await quiet();
			// A wrong second key does nothing, and a late one is a new first.
			await page.keyboard.press("g");
			await page.keyboard.press("x");
			await page.keyboard.press("n");
			await page.keyboard.press("g");
			await page.waitForTimeout(1700);
			await page.keyboard.press("n");
			await page.waitForTimeout(600);
			assert.equal(pathOf(page), "/messages");
			await go(page, "h", "/");
			await quiet();
			await go(page, "n", "/news");
			await quiet();
			// C writes a post: the feed has the bar for it.
			await page.keyboard.press("c");
			await page.waitForURL((url) => url.pathname === "/");
			await page.locator("textarea:focus, [contenteditable]:focus").waitFor();
			await shot("go-1-write");
		},
	},
	{
		as: "marlowe",
		context: NO_WORKER,
		name: "pages",
		play: async ({ open, page, shot, site }) => {
			const { posts, userId } = site.shortcuts;
			forget({ posts, userId });
			await site.people.marlowe.call("PUT", `/library/items/post/${posts[0]}`);
			for (const [name, address, own] of WORKS) {
				await open(address);
				const all = [...SITE, ...PLACES, ...own].toSorted().join();
				// The list is from when it opened: the page may come in later.
				await until(`what ? lists on ${address}, not ${all}`, async () => {
					const now = await listed(page);
					const lines = now.filter((id) => !SOMETIMES.includes(id)).join();
					if (lines === all) {
						return true;
					}
					await closeHelp(page);
					return lines;
				});
				await shot(`pages-${name}`);
				await closeHelp(page);
				if (own.includes("list.next")) {
					await choose(page, "j", "");
					await isInSight(page);
					await shot(`pages-${name}-chosen`);
				}
			}
		},
	},
	{
		as: "marlowe",
		context: NO_WORKER,
		name: "find",
		play: async ({ open, page, shot }) => {
			await open("/?sort=following");
			await rows(page).first().waitFor();
			await listed(page);
			const box = help(page).getByLabel("Find a shortcut");
			await box.fill("save");
			const lines = help(page).locator("[data-shortcut-line]");
			assert.ok((await lines.count()) < 4, "the search finds too much");
			await help(page).locator('[data-shortcut-line="item.save"]').waitFor();
			await shot("find-1-save");
			await box.fill("teapot");
			await help(page).getByText('No shortcut for "teapot".').waitFor();
			await shot("find-2-nothing");
		},
	},
	{
		as: "marlowe",
		context: NO_WORKER,
		name: "entry",
		play: async ({ open, page, quiet, shot, site, view }) => {
			forget(site.shortcuts);
			await open("/tools");
			await awake(page);
			await page.keyboard.press("j");
			const name = await page.evaluate(
				() => document.activeElement?.textContent
			);
			await page.keyboard.press("Enter");
			// The entry slides over the list, and has the keys of an item.
			const sheet = page.locator("[data-key-sheet]");
			await sheet.waitFor();
			await quiet();
			await shot("entry-1-over-the-list");
			const now = await listed(page);
			assert.ok(now.includes("item.save"), `no save over the list: ${now}`);
			assert.ok(!now.includes("go.news"), "the page's keys work behind it");
			await closeHelp(page);
			assert.equal(await sheet.count(), 1, "Escape closed the entry too");
			await page.keyboard.press("s");
			await page
				.getByText("Added to Saved")
				.filter({ visible: true })
				.waitFor();
			await shot("entry-2-saved");
			await page.keyboard.press("Escape");
			if (view.width >= 500) {
				await page.keyboard.press("Escape");
				await sheet.waitFor({ state: "hidden" });
				assert.ok(name, "nothing was chosen");
				await choose(page, "j", "");
			}
		},
	},
	{
		as: "marlowe",
		context: NO_WORKER,
		name: "commands",
		play: async ({ open, page, quiet, shot, view }) => {
			await open("/");
			await awake(page);
			await page.keyboard.press("Control+k");
			await search(page).waitFor();
			const commands = search(page).locator("[data-command]");
			if (view.width < 500) {
				await shot("commands-1-phone");
				assert.equal(await commands.count(), 0);
				return;
			}
			await commands.first().waitFor();
			await shot("commands-1-all");
			await page.keyboard.type("news");
			await until("the commands are not searched", async () => {
				const found = await commands.evaluateAll((all) =>
					all.map((one) => one.dataset.command)
				);
				return found.join() === "go.news" || found;
			});
			await page.keyboard.press("ArrowDown");
			await shot("commands-2-news");
			await page.keyboard.press("ArrowUp");
			await page.keyboard.press("ArrowDown");
			await page.keyboard.press("Enter");
			await page.waitForURL((url) => url.pathname === "/news");
			await quiet();
			// The same list as "?", with the keys of the page under the search.
			await page.keyboard.press("Control+k");
			await search(page)
				.getByRole("button", { name: "Keyboard shortcuts" })
				.click();
			await help(page).locator('[data-shortcut-line="list.next"]').waitFor();
			await closeHelp(page);
		},
	},
	{
		as: "marlowe",
		context: NO_WORKER,
		name: "hints",
		play: async ({ open, page, shot, view }) => {
			await open("/");
			await awake(page);
			const hints = page.locator("[data-key-hint]").filter({ visible: true });
			if (view.width < 500) {
				assert.equal(await hints.count(), 0, "a phone shows keys");
				await listed(page);
				await shot("hints-1-phone-list");
				return;
			}
			await page
				.getByRole("navigation", { name: "Main navigation" })
				.getByRole("link", { name: "News" })
				.hover();
			await shot("hints-1-rail");
			await page
				.getByRole("button", { name: /^Account menu/ })
				.first()
				.click();
			// The row has its key beside the words.
			const row = page.getByText(/^Keyboard shortcuts/);
			await row.waitFor();
			await shot("hints-2-menu");
			await row.click();
			await help(page).waitFor();
		},
	},
	{
		as: "marlowe",
		context: NO_WORKER,
		name: "mac",
		play: async ({ context, open, page, shot, view }) => {
			if (view.width < 500) {
				return;
			}
			await context.addInitScript(() => {
				Object.defineProperty(Navigator.prototype, "platform", {
					get: () => "MacIntel",
				});
			});
			await open("/");
			await awake(page);
			await page.keyboard.press("Meta+k");
			await search(page).waitFor();
			await page.keyboard.press("Escape");
			await search(page).waitFor({ state: "hidden" });
			await listed(page);
			const keys = await help(page)
				.locator('[data-shortcut-line="search"] kbd')
				.allTextContents();
			assert.ok(keys.includes("⌘"), `search is ${keys} on a Mac`);
			await shot("mac-1-list");
		},
	},
	{
		context: NO_WORKER,
		name: "visitor",
		play: async ({ open, page, shot }) => {
			await open("/news");
			await awake(page);
			const now = await listed(page);
			for (const id of ["write", "go.messages", "go.account", "bar"]) {
				assert.ok(!now.includes(id), `a visitor is offered ${id}`);
			}
			assert.ok(now.includes("go.home") && now.includes("list.next"));
			await shot("visitor-1-list");
		},
	},
];
