// A bookmark means Save and a heart means Like (#208): saving from a card, a
// row of the feed, a component's page and the sheet a tool opens in, the
// folders of a save, and the heart on a post. Each one again after a reload.

import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { mongo, mongoJson } from "./real-site.stack.mjs";

const PANEL = "Added to Saved";
const FOLDERS = ["Kitchen", "Workshop"];
const NEW_FOLDER = "Reading corner";
const LIMIT = "A free account has 3 folders.";
const PATIENCE_MS = 15_000;

/**
 * Behind the site's service worker, WebKit asks the real network for the
 * answers this test makes up: the failed removal and the profile pictures.
 */
const NO_WORKER = { serviceWorkers: "block" };

/** One word of each name is in no other name, so a search finds only that. */
const TOOLS = {
	card: ["Pinwhistle Kettle", "pinwhistle-kettle"],
	feed: ["Quarrelsome Ledger", "quarrelsome-ledger"],
	folders: ["Marzipan Drawers", "marzipan-drawers"],
	sheet: ["Snowglobe Lantern", "snowglobe-lantern"],
};
const LIBRARY = ["Tumbleweed Blocks", "tumbleweed-blocks"];
const COMPONENT = ["Tumbleweed Button", "tumbleweed-button"];

const search = ([, slug]) => `/directory?type=tools&q=${slug.split("-")[0]}`;

/** The maker, its tools and its component; answers their ids by slug. */
function addEntries() {
	return mongoJson(`
		const at = new Date(Date.now() - 30 * 86400000);
		const brandId = db.brands.insertOne({
			name: "Save Like Works", slug: "save-like-works",
			website: "https://example.com", description: "Makes the tools of this look.",
			verified: true, createdAt: at, updatedAt: at,
		}).insertedId;
		const ids = {};
		const add = (kind, name, slug, more) => {
			ids[slug] = db.entries.insertOne({
				kind, name, slug, brandId,
				tagline: "Keeps small things where you left them",
				description: "A made-up entry of the test site.",
				homepageUrl: "https://example.com/" + slug,
				categories: [kind === "tool" ? "Developer Tools" : "UI Components"],
				tags: ["save-like"], pricing: "free",
				body: { overview: "It keeps small things.", keyFeatures: ["Small"], gettingStarted: "Open it." },
				status: "published", source: { kind: "manual" }, viewCount: 0,
				publishedAt: at, sharedAt: at, createdAt: at, updatedAt: at, ...more,
			}).insertedId;
		};
		for (const [name, slug] of ${JSON.stringify(Object.values(TOOLS))}) {
			add("tool", name, slug);
		}
		const [library, librarySlug] = ${JSON.stringify(LIBRARY)};
		add("component-library", library, librarySlug);
		const [component, componentSlug] = ${JSON.stringify(COMPONENT)};
		add("component", component, componentSlug, {
			componentLibrarySlug: librarySlug, componentSlug,
			componentPreview: { demoId: "button", type: "demo" },
			parentLibraryId: ids[librarySlug],
		});
		JSON.stringify(Object.fromEntries(
			Object.entries(ids).map(([slug, id]) => [slug, String(id)])));
	`);
}

/** Juno saves and likes, on the free plan; Pell wrote the post. */
export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const juno = new Person("Juno Fairway", "juno-fairway");
	const pell = new Person("Pell Marsh", "pell-marsh");
	for (const person of [juno, pell]) {
		await person.join();
		await person.profile();
	}
	const ids = addEntries();
	await juno.call("PUT", "/follows/publisher/save-like-works");
	const post = await pell.call("POST", "/community/feed", {
		body: "I sorted my bookmarks into three folders and found two tools I forgot.",
		tags: ["agents"],
		type: "discussion",
	});
	const userId = mongoJson(
		`JSON.stringify(String(db.user.findOne({ email: ${JSON.stringify(juno.email)} })._id))`
	);
	Object.assign(people, { juno });
	return { ids, post: post?.id, userId };
}

/** Nothing saved, no folder and no like, as before the first view. */
function forget({ post, userId }) {
	mongo(`
		const mine = { userId: { $in: ["${userId}", new ObjectId("${userId}")] } };
		db.saves.deleteMany(mine);
		db.getCollection("collections").deleteMany(mine);
		db.itemreactions.updateMany({}, { $pull: { likedBy: "${userId}" } });
		db.communityposts.updateOne(
			{ _id: new ObjectId("${post}") }, { $pull: { likedBy: "${userId}" } });
	`);
}

/** The bookmark of an entry, by the words a screen reader says. */
function bookmark(scope, [name], saved) {
	return scope
		.getByRole("button", {
			exact: true,
			name: saved ? `${name} saved, open options` : `Save ${name}`,
		})
		.filter({ visible: true })
		.first();
}

/** The bookmark has this name, and is filled only when it is saved. */
async function isSaved(scope, tool, saved = true) {
	const button = bookmark(scope, tool, saved);
	await button.waitFor();
	const icon = button.locator("svg.lucide-bookmark");
	assert.equal(await icon.count(), 1, "Save is not a bookmark");
	assert.equal(
		await icon.getAttribute("fill"),
		saved ? "currentColor" : "none",
		`${tool[0]}: the bookmark's filling`
	);
	return button;
}

const panelOf = (page) =>
	page.getByRole("dialog", { exact: true, name: PANEL });

/** Below 640 px the panel is a drawer at the bottom, else a small popover. */
async function standsWhereItShould(page, view) {
	const drawer = page.locator('[data-slot="drawer-content"]');
	if (view.width >= 640) {
		assert.equal(await drawer.count(), 0, "a drawer on a wide screen");
		return;
	}
	const box = await panelOf(page).boundingBox();
	const { height, width } = page.viewportSize();
	assert.equal(await drawer.filter({ visible: true }).count(), 1, "no drawer");
	assert.ok(box.x >= 0 && box.x + box.width <= width, "wider than the screen");
	assert.ok(box.width > width - 40, "not as wide as the screen");
	const gap = height - box.y - box.height;
	assert.ok(gap >= 0 && gap <= 16, `${gap}px over the bottom`);
	assert.ok(box.height <= height / 2 + 1, "taller than half the screen");
}

async function closePanel(page) {
	await page.keyboard.press("Escape");
	await panelOf(page).waitFor({ state: "hidden" });
	// The drawer takes its own step off the history.
	await page.waitForTimeout(400);
}

/** Presses the empty bookmark; the panel opens by itself. */
async function save(page, scope, tool) {
	await (await isSaved(scope, tool, false)).click();
	await panelOf(page).waitFor();
}

/** What the server holds for the entry. */
const held = (person, id) =>
	person.call("GET", `/library/saves/check?entryId=${id}`);

/** Waits until the server has the entry in exactly these folders. */
async function inFolders(person, id, names) {
	const end = Date.now() + PATIENCE_MS;
	const wanted = [...names].sort();
	for (;;) {
		const [folders, status] = await Promise.all([
			person.call("GET", "/library/collections"),
			held(person, id),
		]);
		const now = status.collectionIds
			.map((one) => folders.find(({ _id }) => _id === one)?.name ?? one)
			.sort();
		if (now.join() === wanted.join()) {
			return;
		}
		assert.ok(Date.now() < end, `in ${now.join()}, not in ${wanted.join()}`);
		await wait(300);
	}
}

/**
 * The heart has this name and state, and is filled only when it is liked. The
 * count must be right at once: the next live count comes 15 seconds later and
 * would hide a wrong one.
 */
async function isLiked(scope, liked) {
	const heart = scope
		.getByRole("button", { exact: true, name: liked ? "Like, 1 like" : "Like" })
		.filter({ visible: true })
		.first();
	await heart.waitFor({ timeout: 6000 });
	assert.equal(await heart.getAttribute("aria-pressed"), String(liked));
	assert.equal(
		await heart.locator("svg").first().getAttribute("fill"),
		liked ? "currentColor" : "none",
		"the heart's filling"
	);
	return heart;
}

/** Loads the address of the page again. */
function reload(page, open) {
	const { pathname, search: query } = new URL(page.url());
	return open(pathname + query);
}

const folderRow = (page, name) =>
	panelOf(page).getByRole("button", { exact: true, name });

/** Which folders the open panel marks as holding the entry. */
async function marked(page, states) {
	for (const [name, on] of Object.entries(states)) {
		await panelOf(page)
			.locator(`button[aria-pressed="${on}"]`)
			.filter({ hasText: name })
			.waitFor();
	}
}

async function nameFolder(page, name) {
	const panel = panelOf(page);
	await panel.getByRole("button", { name: "New folder" }).click();
	await panel.getByRole("textbox", { name: "Folder name" }).fill(name);
	await panel
		.getByRole("button", { exact: true, name: "Create folder" })
		.click();
}

export const scenes = [
	{
		as: "juno",
		context: NO_WORKER,
		name: "card",
		play: async ({ open, page, shot, site, view }) => {
			const id = site["save-like"].ids[TOOLS.card[1]];
			const { juno } = site.people;
			forget(site["save-like"]);
			await open(search(TOOLS.card));
			await isSaved(page, TOOLS.card, false);
			await shot("1-card-not-saved");
			await save(page, page, TOOLS.card);
			await shot("2-card-panel");
			await standsWhereItShould(page, view);
			await closePanel(page);
			await isSaved(page, TOOLS.card);

			await reload(page, open);
			await isSaved(page, TOOLS.card);
			await shot("3-card-after-reload");
			assert.equal((await held(juno, id)).saved, true);

			// And out again, also after a reload.
			await bookmark(page, TOOLS.card, true).click();
			await panelOf(page)
				.getByRole("button", { name: "Remove from Saved" })
				.click();
			await isSaved(page, TOOLS.card, false);
			await page.waitForTimeout(1000);
			await reload(page, open);
			await isSaved(page, TOOLS.card, false);
			assert.equal((await held(juno, id)).saved, false);
		},
	},
	{
		as: "juno",
		context: NO_WORKER,
		name: "feed-row",
		play: async ({ open, page, shot, site, view }) => {
			forget(site["save-like"]);
			const row = page
				.getByRole("article")
				.filter({ hasText: TOOLS.feed[0] })
				.filter({ visible: true })
				.first();
			await open("/?sort=following");
			await row.scrollIntoViewIfNeeded();
			await isLiked(row, false);
			await save(page, row, TOOLS.feed);
			await standsWhereItShould(page, view);
			await closePanel(page);
			await isSaved(row, TOOLS.feed);
			// Saving is not liking.
			await (await isLiked(row, false)).click();
			await isLiked(row, true);
			await isSaved(row, TOOLS.feed);
			await shot("4-row-saved-and-liked");

			await page.waitForTimeout(1000);
			await reload(page, open);
			await row.scrollIntoViewIfNeeded();
			await isSaved(row, TOOLS.feed);
			await (await isLiked(row, true)).click();
			// Taking the like back leaves it saved.
			await isLiked(row, false);
			await page.waitForTimeout(1000);
			await reload(page, open);
			await row.scrollIntoViewIfNeeded();
			await isSaved(row, TOOLS.feed);
			await isLiked(row, false);
			await shot("5-row-saved-not-liked");
		},
	},
	{
		as: "juno",
		context: NO_WORKER,
		name: "component",
		play: async ({ open, page, shot, site, view }) => {
			forget(site["save-like"]);
			await open(`/libraries/${LIBRARY[1]}/${COMPONENT[1]}`);
			await save(page, page, COMPONENT);
			await shot("6-component-panel");
			await standsWhereItShould(page, view);
			await closePanel(page);
			await reload(page, open);
			await isSaved(page, COMPONENT);
			await shot("7-component-after-reload");
		},
	},
	{
		as: "juno",
		context: NO_WORKER,
		name: "sheet",
		play: async ({ open, page, shot, site, view }) => {
			forget(site["save-like"]);
			const [name, slug] = TOOLS.sheet;
			await open(search(TOOLS.sheet));
			await page
				.locator(`main a[href^="/tools/${slug}"]`)
				.filter({ visible: true })
				.first()
				.click();
			const sheet = page.getByRole("dialog", { exact: true, name });
			await sheet.waitFor();
			await page.waitForTimeout(700);
			await save(page, sheet, TOOLS.sheet);
			await shot("8-sheet-panel");
			await standsWhereItShould(page, view);
			// Escape closes the panel and leaves the sheet open.
			await closePanel(page);
			await isSaved(sheet, TOOLS.sheet);
			assert.equal(new URL(page.url()).pathname, `/tools/${slug}`);

			// The same address by itself is the tool's own page.
			await reload(page, open);
			await isSaved(page, TOOLS.sheet);
			assert.equal(await sheet.count(), 0, "still a sheet after a reload");
			await shot("9-tool-page-after-reload");
			await open(search(TOOLS.sheet));
			await isSaved(page, TOOLS.sheet);
		},
	},
	{
		as: "juno",
		context: NO_WORKER,
		// The fourth folder is refused, and one answer is made to fail.
		expected: [
			"/library/collections answered 402",
			"/library/saves/# answered 503",
		],
		name: "folders",
		play: async ({ open, page, shot, site }) => {
			const { ids } = site["save-like"];
			const { juno } = site.people;
			const [, slug] = TOOLS.folders;
			const id = ids[slug];
			forget(site["save-like"]);
			const collectionIds = [];
			for (const name of FOLDERS) {
				const made = await juno.call("POST", "/library/collections", { name });
				collectionIds.push(made._id);
			}
			await juno.call("POST", "/library/saves", { collectionIds, entryId: id });

			await open(`/tools/${slug}`);
			await reload(page, open);
			await (await isSaved(page, TOOLS.folders)).click();
			await marked(page, { Kitchen: true, Workshop: true });
			await nameFolder(page, NEW_FOLDER);
			await marked(page, { Kitchen: true, [NEW_FOLDER]: true, Workshop: true });
			await inFolders(juno, id, [...FOLDERS, NEW_FOLDER]);
			await shot("10-folders-three");

			await folderRow(page, "Kitchen").click();
			await marked(page, { Kitchen: false, Workshop: true });
			await inFolders(juno, id, ["Workshop", NEW_FOLDER]);

			// Three folders are what a free account has; the name stays.
			await nameFolder(page, "One too many");
			const panel = panelOf(page);
			await panel.getByRole("alert").filter({ hasText: LIMIT }).waitFor();
			assert.equal(
				await panel.getByRole("textbox", { name: "Folder name" }).inputValue(),
				"One too many"
			);
			await shot("11-folders-limit");
			await panel
				.getByRole("button", { name: "Cancel folder creation" })
				.click();

			// A save that could not be removed is still there, in its folders.
			const calls = /\/api\/library\/saves\/[\da-f]{24}$/;
			await page.route(calls, (route) =>
				route.request().method() === "DELETE"
					? route.fulfill({
							headers: {
								"access-control-allow-credentials": "true",
								"access-control-allow-origin": new URL(page.url()).origin,
							},
							json: { error: "Not now" },
							status: 503,
						})
					: route.fallback()
			);
			await panel.getByRole("button", { name: "Remove from Saved" }).click();
			await page
				.getByText("Could not remove it from Saved. Try again.")
				.first()
				.waitFor();
			await page.unroute(calls);
			await shot("12-not-removed");
			await page.waitForTimeout(400);
			await (await isSaved(page, TOOLS.folders)).click();
			await marked(page, {
				Kitchen: false,
				[NEW_FOLDER]: true,
				Workshop: true,
			});
			await folderRow(page, "Kitchen").click();
			await inFolders(juno, id, [...FOLDERS, NEW_FOLDER]);
			await closePanel(page);

			await reload(page, open);
			await (await isSaved(page, TOOLS.folders)).click();
			await marked(page, { Kitchen: true, [NEW_FOLDER]: true, Workshop: true });

			// The Saved page has the same folders, on the free plan too.
			await open("/library");
			const pill = { name: /^Workshop/ };
			await page.getByRole("button", pill).click();
			// The folder goes into the address first, so the pill follows a moment later.
			await page.getByRole("button", { ...pill, pressed: true }).waitFor();
			await isSaved(page, TOOLS.folders);
			// The colours of the pill change slowly.
			await page.waitForTimeout(400);
			await shot("13-saved-page-folder");
		},
	},
	{
		as: "juno",
		context: NO_WORKER,
		name: "like-post",
		play: async ({ open, page, shot, site }) => {
			const { post } = site["save-like"];
			const main = page.locator("main");
			forget(site["save-like"]);
			await open(`/posts/${post}`);
			await (await isLiked(main, false)).click();
			await isLiked(main, true);
			await shot("14-post-liked");
			await page.waitForTimeout(1000);
			await reload(page, open);
			await (await isLiked(main, true)).click();
			await isLiked(main, false);
			await page.waitForTimeout(1000);
			await reload(page, open);
			await isLiked(main, false);

			// The same request twice, as a bad line sends it, is one like.
			const { juno } = site.people;
			const like = `/community/feed/${post}/like`;
			for (const liked of [true, true, false, false]) {
				const now = await juno.call("POST", like, { liked });
				assert.deepEqual(now, { liked, likeCount: liked ? 1 : 0 });
			}
			// The heart keeps the last of three quick presses.
			const heart = main.getByRole("button", { name: /^Like(, 1 like)?$/ });
			for (let press = 0; press < 3; press += 1) {
				await heart.first().click();
			}
			await isLiked(main, true);
			await page.waitForTimeout(1500);
			await reload(page, open);
			await isLiked(main, true);
		},
	},
];
