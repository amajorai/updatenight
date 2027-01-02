// The one row of buttons under everything people can like (#717): like,
// comment, send and save, in this order and the same size, under a post, an
// article, a news story and a tool, in the feed, on their own pages and on a
// profile. Saving a post and a story puts them in the Library, and every
// state is still right after Back, Forward and a reload.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { mongo, mongoJson } from "./real-site.stack.mjs";

/** Behind the site's service worker, WebKit asks the real network. */
const NO_WORKER = { serviceWorkers: "block" };
const IPAD = { hasTouch: true, viewport: { height: 1180, width: 820 } };

const POST = "I moved our release notes into the app and people read them now.";
const ARTICLE = "What a release note is for";
const STORY = "Velvet Anvil adds a quiet mode";
const TOOL = ["Velvet Anvil", "velvet-anvil"];
const TAGLINE = "Shapes release notes while you sleep";

const ICON_PX = 22;
const ROUND_PX = 36;
const FINGER_PX = 44;
const PATIENCE_MS = 15_000;

/** A made-up maker, its tool and a story about it; answers the story's id. */
function addCatalog() {
	return mongoJson(`
		const at = new Date(Date.now() - 20 * 86400000);
		const now = new Date();
		const brandId = db.brands.insertOne({
			name: "Action Row Works", slug: "action-row-works",
			website: "https://example.com", description: "Makes the tool of this look.",
			verified: true, createdAt: at, updatedAt: at,
		}).insertedId;
		db.entries.insertOne({
			kind: "tool", name: ${JSON.stringify(TOOL[0])}, slug: ${JSON.stringify(TOOL[1])}, brandId,
			tagline: ${JSON.stringify(TAGLINE)},
			description: "A made-up entry of the test site.",
			homepageUrl: "https://example.com/velvet-anvil",
			categories: ["Developer Tools"], tags: ["action-row"], pricing: "free",
			body: { overview: "It shapes notes.", keyFeatures: ["Notes"], gettingStarted: "Open it." },
			status: "published", source: { kind: "manual" }, viewCount: 0,
			publishedAt: at, sharedAt: now, createdAt: at, updatedAt: at,
		});
		const story = db.news.insertOne({
			title: ${JSON.stringify(STORY)}, summary: "The tool now waits until you stop typing.",
			sourceKey: "https://example.com/quiet-mode", sourceName: "Example Notes",
			sourceUrl: "https://example.com/quiet-mode", source: { kind: "feed" },
			category: "update", status: "published", topics: ["agents"],
			createdAt: now, ingestedAt: now, postedAt: now, updatedAt: now,
		}).insertedId;
		JSON.stringify(String(story));
	`);
}

/** Isolde reads and saves; Corwin wrote the post and the article. */
export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const isolde = new Person("Isolde Quarry", "isolde-quarry");
	const corwin = new Person("Corwin Hatch", "corwin-hatch");
	for (const person of [isolde, corwin]) {
		await person.join();
		await person.profile();
	}
	const story = addCatalog();
	await isolde.call("PUT", "/follows/person/corwin-hatch");
	await isolde.call("PUT", "/follows/publisher/action-row-works");
	const post = await corwin.call("POST", "/community/feed", {
		body: POST,
		tags: ["agents"],
		type: "discussion",
	});
	const article = randomUUID().replaceAll("-", "").slice(0, 24);
	await corwin.call("POST", `/community/articles/${article}/publish`, {
		markdown: "It tells people what changed for them, and nothing else.",
		title: ARTICLE,
	});
	const userId = mongoJson(
		`JSON.stringify(String(db.user.findOne({ email: ${JSON.stringify(isolde.email)} })._id))`
	);
	Object.assign(people, { corwin, isolde });
	return { article, post: post?.id, story, userId };
}

/** Nothing saved and nothing liked, as before the first view. */
function forget({ post, userId }) {
	mongo(`
		db.saveditems.deleteMany({ userId: "${userId}" });
		db.saves.deleteMany({ userId: { $in: ["${userId}", new ObjectId("${userId}")] } });
		db.communityposts.updateOne(
			{ _id: new ObjectId("${post}") }, { $pull: { likedBy: "${userId}" } });
	`);
}

/** The row of buttons of the card with these words, or the first of a page. */
function rowOf(page, words) {
	const scope = words
		? page
				.locator("main :is(article, li)")
				.filter({ has: page.locator("[data-action-row]"), hasText: words })
				.filter({ visible: true })
				.first()
		: page.locator("main");
	return scope.locator("[data-action-row]").filter({ visible: true }).first();
}

/** In the page: where the four buttons stand, and how large they are. */
function measure(row) {
	const box = (element) => {
		const { height, left, right, top, width } = element.getBoundingClientRect();
		return { height, left, right, top, width };
	};
	const save = row.querySelector("svg.lucide-bookmark")?.closest("button");
	const four = {
		comment: row.querySelector("a"),
		like: row.querySelector('button[aria-label^="Like"]'),
		save,
		send: row.querySelector("summary"),
	};
	const missing = Object.keys(four).filter((name) => !four[name]);
	if (missing.length > 0) {
		return { missing };
	}
	return {
		boxes: Object.fromEntries(
			Object.entries(four).map(([name, element]) => [name, box(element)])
		),
		icons: Object.values(four).map((one) => box(one.querySelector("svg"))),
		missing,
		touch: matchMedia("(pointer: coarse)").matches,
	};
}

/** Like, comment, send, save: in this order, in a line and large enough. */
async function isRight(row, { touch }) {
	await row.waitFor();
	await row.scrollIntoViewIfNeeded();
	const found = await row.evaluate(measure);
	assert.deepEqual(found.missing, [], "a button is missing");
	assert.equal(found.touch, touch, "the browser's kind of pointer");
	const { comment, like, save, send } = found.boxes;
	const line = [like, comment, send, save];
	for (const [at, button] of line.entries()) {
		const least = touch ? FINGER_PX : ROUND_PX;
		assert.ok(button.height >= least - 0.5, `${button.height}px high`);
		assert.ok(button.width >= least - 0.5, `${button.width}px wide`);
		assert.ok(Math.abs(button.top - like.top) < 1, "not on one line");
		const before = line[at - 1];
		assert.ok(!before || button.left >= before.right - 0.5, "out of order");
	}
	assert.ok(save.left - send.right < 8, "Save stands apart from Send");
	assert.ok(Math.abs(save.width - send.width) < 1, "Save has another size");
	for (const icon of found.icons) {
		assert.ok(Math.abs(icon.width - ICON_PX) < 1, `an icon of ${icon.width}px`);
	}
}

/** The bookmark of a post or story, with the state it should have. */
async function bookmark(row, noun, saved) {
	const button = row.getByRole("button", {
		exact: true,
		name: `Save ${noun}`,
		pressed: saved,
	});
	await button.waitFor();
	assert.equal(
		await button.locator("svg.lucide-bookmark").getAttribute("fill"),
		saved ? "currentColor" : "none",
		"the bookmark's filling"
	);
	return button;
}

/** Waits until the server holds exactly these saves, the last one first. */
async function serverHas(person, keys) {
	const end = Date.now() + PATIENCE_MS;
	for (;;) {
		const { items } = await person.call("GET", "/library/items");
		const now = items.map(({ id, type }) => `${type}:${id}`);
		if (now.join() === keys.join()) {
			return;
		}
		assert.ok(Date.now() < end, `saved ${now.join()}, not ${keys.join()}`);
		await wait(300);
	}
}

/** Every place the row is in, one picture of each. */
async function everywhere({ open, page, shot, site }, touch, mark) {
	const { article, post, story } = site["action-row"];
	await open("/?sort=following");
	for (const [name, words] of [
		["post", POST],
		["article", ARTICLE],
		["tool", TAGLINE],
	]) {
		const row = rowOf(page, words);
		await isRight(row, { touch });
		await shot(`${mark}feed-${name}`);
	}
	for (const [name, address, words] of [
		["post-page", `/posts/${post}`],
		["article-page", `/articles/${article}`],
		["story-page", `/news/${story}`],
		["news-list", "/news", STORY],
		["profile-posts", "/people/corwin-hatch?tab=posts", POST],
		["profile-articles", "/people/corwin-hatch?tab=articles", ARTICLE],
	]) {
		await open(address);
		await isRight(rowOf(page, words), { touch });
		await shot(`${mark}${name}`);
	}
}

export const scenes = [
	{
		as: "isolde",
		context: NO_WORKER,
		name: "everywhere",
		play: async (tools) => {
			forget(tools.site["action-row"]);
			await everywhere(tools, tools.view.width < 500, "1-");
		},
	},
	{
		as: "isolde",
		context: { ...NO_WORKER, ...IPAD },
		name: "ipad",
		play: async (tools) => {
			// The iPad is one size: once in light and once in dark is enough.
			if (tools.view.width >= 500) {
				forget(tools.site["action-row"]);
				await everywhere(tools, true, "2-ipad-");
			}
		},
	},
	{
		as: "isolde",
		context: NO_WORKER,
		name: "save",
		play: async ({ open, page, quiet, shot, site }) => {
			const ids = site["action-row"];
			const { isolde } = site.people;
			const saves = {
				post: `post:${ids.post}`,
				story: `news:${ids.story}`,
			};
			forget(ids);
			await open("/?sort=following");
			const inFeed = rowOf(page, POST);
			await inFeed.scrollIntoViewIfNeeded();
			await (await bookmark(inFeed, "post", false)).click();
			await bookmark(inFeed, "post", true);
			await inFeed.getByRole("button", { exact: true, name: "Like" }).click();
			await shot("3-saved-and-liked");
			await serverHas(isolde, [saves.post]);

			// The post's own page has both, and so has the feed after Back.
			await inFeed.locator("a").first().click();
			await page.waitForURL(`**/posts/${ids.post}**`);
			await bookmark(rowOf(page), "post", true);
			await quiet();
			await page.goBack();
			await bookmark(rowOf(page, POST), "post", true);
			await quiet();
			await page.goForward();
			await page.waitForURL(`**/posts/${ids.post}**`);
			await quiet();
			await (await bookmark(rowOf(page), "post", true)).click();
			await bookmark(rowOf(page), "post", false);
			await serverHas(isolde, []);
			await quiet();
			await page.goBack();
			await bookmark(rowOf(page, POST), "post", false);
			// The feed is read again after a save, and its rows are new then.
			await quiet();
			await (await bookmark(rowOf(page, POST), "post", false)).click();
			await bookmark(rowOf(page, POST), "post", true);
			await serverHas(isolde, [saves.post]);

			// A story is saved from its page, and still is after a reload.
			await open(`/news/${ids.story}`);
			await (await bookmark(rowOf(page), "story", false)).click();
			await serverHas(isolde, [saves.story, saves.post]);
			await page.reload();
			await bookmark(rowOf(page), "story", true);
			await shot("4-story-saved-after-reload");

			// Both are in the Library, and leave it from there.
			await open("/library");
			const list = page.getByRole("region", {
				name: "Saved posts and stories",
			});
			await list.getByRole("link", { exact: true, name: STORY }).waitFor();
			await list.getByRole("link", { exact: true, name: POST }).waitFor();
			await shot("5-library");
			await list
				.getByRole("button", { name: `Remove ${STORY} from Saved` })
				.click();
			await serverHas(isolde, [saves.post]);
			assert.equal(await list.getByRole("listitem").count(), 1);
			await list.getByRole("link", { exact: true, name: POST }).click();
			await page.waitForURL(`**/posts/${ids.post}**`);
			await bookmark(rowOf(page), "post", true);
			await quiet();
			await page.goBack();
			await list.getByRole("link", { exact: true, name: POST }).waitFor();
			assert.equal(await list.getByRole("listitem").count(), 1);
			await shot("6-library-after-back");
		},
	},
	{
		context: NO_WORKER,
		name: "visitor",
		play: async ({ open, page, shot, site }) => {
			await open(`/posts/${site["action-row"].post}`);
			await (await bookmark(rowOf(page), "post", false)).click();
			await page.waitForURL(/\/login|[?&](next|returnTo|redirect)=/);
			await shot("7-visitor-signs-in");
		},
	},
];
