// Lists and follows (#420 to #429): a list that could not be loaded says so,
// a long list has pages, Back finds the place, the folder and the vote as
// they were, an unfollow shows in the list, and a new post leaves the pages
// loaded in the feed. Everything here is made up and belongs to two people.

import assert from "node:assert/strict";
import { editorOf, FEED, openDock, send } from "./feature-dock.steps.mjs";
import { mongo, mongoJson } from "./real-site.stack.mjs";

/** Behind the site's service worker, requests cannot be stopped here. */
const NO_WORKER = { serviceWorkers: "block" };
/** No other feature may use this name: its projects would be in the list. */
const RAFT = "Walnut Raft";
const TOOL = "Driftwood Kit";
const KEEPER = "Saltmarsh Keeper";
const NOTE = "Low tide note";
const NEW_POST = "The tide turned early";
const SHORE = "Shore";
const FOLDER = "Tide pool";
const PAGE = "How to dry sea glass";
/** The posts of the feed, not the ones in the column beside it. */
const POSTS = ':not(aside *)[href^="/posts/"]';

/** 30 projects, 30 people, 14 tools and 45 posts, all of them old. */
function addLists(model, fern) {
	return mongoJson(`
		const at = (n) => new Date(Date.now() - (90 + n) * 86400000);
		const project = db.showcaseprojects.findOne({ _id: ObjectId("${model}") });
		const fern = db.builderprofiles.findOne({ handle: "${fern}" });
		const ownerId = fern.userId;
		const owner = { ownerHandle: fern.handle, ownerId, ownerName: fern.displayName };
		const times = (n) => ({ createdAt: at(n), updatedAt: at(n) });
		for (let n = 1; n <= 30; n++) {
			db.showcaseprojects.insertOne({
				...project, ...owner, ...times(n), _id: new ObjectId(),
				tagline: "Folds itself and floats for a while", title: "${RAFT} " + n,
			});
			db.builderprofiles.insertOne({
				...fern, ...times(n), _id: new ObjectId(), displayName: "${KEEPER} " + n,
				handle: "saltmarsh-keeper-" + n, userId: String(new ObjectId()),
			});
		}
		for (let n = 1; n <= 45; n++) {
			db.communityposts.insertOne({
				authorHandle: fern.handle, authorId: ownerId, authorName: fern.displayName,
				body: "${NOTE} " + n, deletedAt: null, likedBy: [], ownerPublic: true,
				replyCount: 0, replyToId: null, rootId: null, status: "published", tags: [],
				target: null, type: "discussion", uniqueViewCount: 0, viewCount: 0, ...times(n),
			});
		}
		const brandId = db.brands.insertOne({
			name: "Driftwood Works", slug: "driftwood-works", website: "https://example.com",
			description: "Makes the kits of this look.", verified: true, ...times(1),
		}).insertedId;
		const ids = [];
		for (let n = 1; n <= 14; n++) {
			ids.push(String(db.entries.insertOne({
				kind: "tool", name: "${TOOL} " + n, slug: "driftwood-kit-" + n, brandId,
				tagline: "Turns what the sea leaves into shelves",
				description: "A made-up entry of the test site.",
				homepageUrl: "https://example.com/driftwood-" + n,
				categories: ["Developer Tools"], tags: ["driftwood"], pricing: "free",
				body: { overview: "It makes shelves.", keyFeatures: ["Dry"], gettingStarted: "Open it." },
				status: "published", source: { kind: "manual" }, viewCount: 0,
				publishedAt: at(n), sharedAt: at(n), ...times(n),
			}).insertedId));
		}
		JSON.stringify(ids);
	`);
}

/** Wren reads, follows and saves; Fern made what is in the lists. */
export async function prepare({ people, project }) {
	const Person = people.ada.constructor;
	const wren = new Person("Wren Tidewater", "wren-tidewater");
	const fern = new Person("Fern Saltmarsh", "fern-saltmarsh");
	for (const person of [wren, fern]) {
		await person.join();
		await person.profile();
	}
	const ids = addLists(project, fern.handle);
	const shore = await wren.call("POST", "/library/collections", {
		name: SHORE,
	});
	for (const entryId of ids) {
		await wren.call("POST", "/library/saves", {
			collectionIds: [shore._id],
			entryId,
		});
	}
	await wren.call("POST", "/me/library/items", {
		note: "",
		source: "popup",
		tags: [],
		title: PAGE,
		type: "article",
		url: "https://example.com/sea-glass",
	});
	Object.assign(people, { fern, wren });
}

const topOf = (page) =>
	page.evaluate(() => document.querySelector("main").scrollTop);

/** Opens a row far down in the list and comes back: the place is the same. */
async function placeKept(page, link) {
	await link.evaluate((element) => element.scrollIntoView({ block: "center" }));
	await page.waitForTimeout(400);
	const before = await topOf(page);
	assert.ok(before > 200, `the list is too short to tell: ${before}`);
	const from = page.url();
	await link.click();
	await page.waitForURL((url) => url.href !== from);
	await page.waitForTimeout(800);
	await page.goBack();
	await page.waitForURL(from);
	await link.waitFor();
	const end = Date.now() + 8000;
	let now = await topOf(page);
	while (Math.abs(now - before) > 8 && Date.now() < end) {
		await page.waitForTimeout(200);
		now = await topOf(page);
	}
	assert.ok(Math.abs(now - before) <= 8, `was at ${before}, is at ${now}`);
}

const failed = (page, words) =>
	page.getByRole("alert").filter({ hasText: words }).waitFor();

/** The box in place of an empty list. */
const boxed = (page, title) =>
	page.locator('[data-slot="empty-title"]').filter({ hasText: title });

export const scenes = [
	{
		as: "wren",
		name: "not-loaded",
		play: async ({ open, page, shot }) => {
			// The search page cuts long words, so they are no outage there. What it
			// says in an outage: app/search/search-page.test.tsx.
			await open(`/search?q=${"a+long+question+".repeat(40)}`);
			await page.getByRole("heading", { level: 1, name: "Search" }).waitFor();
			assert.equal(
				await page.getByText("The search did not work").count(),
				0,
				"a long text broke the search page"
			);
			await shot("1-search-long");
			// Words longer than the API takes: the read fails, as in an outage.
			const long = "sea+glass+".repeat(12);
			await open(`/projects?q=${long}`);
			await failed(page, "We could not load the projects right now.");
			await shot("2-projects-failed");
			await open(`/talent?q=${long}`);
			await failed(page, "We could not load the people right now.");
			await shot("3-people-failed");
		},
	},
	{
		as: "wren",
		name: "pages",
		play: async ({ open, page, shot }) => {
			await open("/projects?q=zzqx");
			await boxed(page, "No projects fit these filters").waitFor();
			await shot("4-projects-no-match");
			await page.getByRole("link", { name: "Clear the filters" }).click();
			await page.waitForURL((url) => url.search === "");
			const words = page.getByRole("textbox", { name: "Search projects" });
			await boxed(page, "No projects fit").waitFor({ state: "hidden" });
			assert.equal(await words.inputValue(), "", "the old words stayed");

			for (const [address, name] of [
				["/projects?q=Walnut+Raft", /^Walnut Raft \d+$/],
				["/talent?q=Saltmarsh+Keeper", /^Saltmarsh Keeper \d+$/],
			]) {
				await open(address);
				const rows = page.locator("main").getByRole("heading", { name });
				await rows.first().waitFor();
				const first = await rows.count();
				const pager = page.getByRole("navigation", { name: "Pages" });
				await pager.scrollIntoViewIfNeeded();
				await shot(`5-pager-${address.slice(1, 7)}`);
				await pager.getByRole("link", { name: "Next" }).click();
				await pager.getByText("Page 2 of 2").waitFor();
				assert.equal(first + (await rows.count()), 30, `${address}: rows`);
				await page.goBack();
				await pager.getByText("Page 1 of 2").waitFor();
			}
			await open("/projects?q=Walnut+Raft&page=9");
			await boxed(page, "Nothing on this page").waitFor();
			await shot("6-past-the-end");
		},
	},
	{
		as: "wren",
		name: "place",
		play: async ({ open, page, shot }) => {
			const lists = [
				["/projects?q=Walnut+Raft", '[href^="/projects/"]', 30],
				["/talent?q=Saltmarsh+Keeper", 'h3 a[href^="/people/"]', 18],
				["/search?q=driftwood", '[href^="/tools/driftwood"]', 9],
			];
			for (const [address, link, nth] of lists) {
				await open(address);
				await placeKept(page, page.locator(`main ${link}`).nth(nth));
			}
			await shot("7-search-after-back");
		},
	},
	{
		as: "wren",
		context: NO_WORKER,
		name: "saved",
		play: async ({ open, page, shot }) => {
			mongo(
				`db.getCollection("collections").deleteMany({ name: "${FOLDER}" })`
			);
			await open("/library");
			const shore = page.getByRole("button", { name: /^Shore\s*14$/ });
			await shore.click();
			await page.waitForURL(/folder=/);
			await placeKept(
				page,
				page.locator('main [href^="/tools/driftwood"]').nth(9)
			);
			assert.equal(await shore.getAttribute("aria-pressed"), "true");
			await shot("8-folder-after-back");

			// A folder made on a card is in the row of folders at once.
			await page
				.getByRole("button", { name: `${TOOL} 1 saved, open options` })
				.first()
				.click();
			const panel = page.getByRole("dialog", { name: "Added to Saved" });
			await panel.getByRole("button", { name: "New folder" }).click();
			await panel.getByRole("textbox", { name: "Folder name" }).fill(FOLDER);
			await panel
				.getByRole("button", { exact: true, name: "Create folder" })
				.click();
			await panel.getByRole("button", { exact: true, name: FOLDER }).waitFor();
			await page.keyboard.press("Escape");
			await panel.waitFor({ state: "hidden" });
			await page.getByRole("button", { name: `More for ${FOLDER}` }).waitFor();
			await shot("9-new-folder");

			// The connection drops during a search of the saved pages.
			await open("/library");
			const search = page.getByRole("searchbox", {
				name: "Search saved pages",
			});
			await page.route("**/library**", (route) =>
				route.request().method() === "POST"
					? route.abort("internetdisconnected")
					: route.fallback()
			);
			await search.fill("sea");
			await page.getByText("Could not load your saved pages.").waitFor();
			await shot("10-pages-failed");
			await page.unroute("**/library**");
			await search.fill("sea glass");
			await page
				.getByText("Could not load your saved pages.")
				.waitFor({ state: "hidden" });
			await page.getByRole("link", { name: PAGE }).waitFor();
		},
	},
	{
		as: "wren",
		name: "vote-and-follow",
		play: async ({ open, page, shot, site }) => {
			mongo(`
				const wren = String(db.user.findOne({ email: "${site.people.wren.email}" })._id);
				db.launches.updateMany({}, { $pull: { likedBy: wren } });
			`);
			await open("/launches");
			const row = page.getByRole("listitem").filter({ hasText: "Log Lantern" });
			const heart = row.locator("button[aria-pressed]");
			const answered = page.waitForResponse(/\/api\/launches\/\w+\/like$/);
			await heart.click();
			await answered;
			await row.getByRole("link", { name: "Log Lantern" }).first().click();
			await page.waitForURL(/\/projects\//);
			await page.waitForTimeout(500);
			await page.goBack();
			await heart.waitFor();
			await page.waitForTimeout(800);
			assert.equal(await heart.getAttribute("aria-pressed"), "true");
			await shot("11-vote-after-back");

			await site.people.wren.call("PUT", "/follows/person/fern-saltmarsh");
			await open("/people/fern-saltmarsh/followers?page=9");
			await boxed(page, "Nothing on this page").waitFor();
			await shot("12-followers-past-the-end");
			await open("/people/wren-tidewater/following");
			const fern = page.locator('main a[href="/people/fern-saltmarsh"]');
			await fern.click();
			await page.waitForURL(/\/people\/fern-saltmarsh$/);
			await page
				.getByRole("button", { exact: true, name: "Following" })
				.click();
			await page
				.getByRole("button", { exact: true, name: "Follow" })
				.and(page.locator(':not([aria-busy="true"])'))
				.waitFor();
			await shot("13-unfollowed");
			await page.goBack();
			await page.waitForURL(/\/following$/);
			await boxed(page, "Not following anyone yet").waitFor();
			assert.equal(await fern.count(), 0, "still in the list");
			await shot("14-following-after-back");
		},
	},
	{
		as: "wren",
		name: "feed",
		play: async ({ open, page, shot }) => {
			const forget = () =>
				mongo(
					`db.communityposts.deleteMany({ body: { $regex: "^${NEW_POST}" } })`
				);
			forget();
			await open("/?sort=recent");
			const main = page.locator("main");
			const deep = main.getByText(`${NOTE} 40`, { exact: true });
			const end = Date.now() + 30_000;
			while ((await deep.count()) === 0) {
				assert.ok(Date.now() < end, "the feed did not load its next pages");
				// To the last row and not into the footer: there the feed waits.
				await main.evaluate((area, posts) => {
					const rows = [...area.querySelectorAll(posts)];
					const low = (row) => row.getBoundingClientRect().bottom;
					rows
						.toSorted((one, other) => low(one) - low(other))
						.at(-1)
						?.scrollIntoView({ block: "end" });
				}, POSTS);
				await page.waitForTimeout(300);
			}
			const loaded = await main.getByText(NOTE).count();
			assert.ok(loaded >= 40, `${loaded} notes`);
			const dock = await openDock(page);
			await editorOf(dock).click();
			await page.keyboard.insertText(NEW_POST);
			await send(dock);
			await main.getByText(NEW_POST).first().waitFor({ state: "attached" });
			await page.waitForTimeout(2000);
			await shot("15-after-a-post");
			assert.ok(await deep.count(), "the pages loaded are gone");
			assert.ok(await page.locator(FEED).count(), "the composer is gone");
			forget();
		},
	},
];
