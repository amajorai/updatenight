// "Continue where you left off" in the feed (#720): Yara reads down Recent,
// leaves, and finds the way back on the next visit, on the same and on a
// second device, when the post is gone, and when it is far down the tab.
// The posts are Petra's; every view starts with new ones.

import assert from "node:assert/strict";
import { mongo, mongoJson, WEB } from "./real-site.stack.mjs";

/** Posts of other features would be new ones too. */
export const alone = true;

const WRITER = "petra-kilnholt";
const READER = "yara-fogbank";
const KEY = "un_feed_reading_v1";
const IPAD = { height: 1180, width: 820 };
/** More than the second a row has to be in view. */
const READ_MS = 1200;
/** Where the post lands under the top of the view. */
const LAND_PX = 72;
const THREAD_ADDRESS = /\/posts\//;

export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const petra = new Person("Petra Kilnholt", WRITER);
	const yara = new Person("Yara Fogbank", READER);
	for (const person of [petra, yara]) {
		await person.join();
		await person.profile();
	}
	Object.assign(people, { petra, yara });
}

/** No post of Petra, and no place of Yara. */
function forget() {
	mongo(`
		const of = (handle) => db.builderprofiles.findOne({ handle }).userId;
		db.communityposts.deleteMany({ authorId: of("${WRITER}") });
		db.feedreadings.deleteMany({ userId: of("${READER}") });
	`);
}

/** Posts written just now, and their ids, newest first. */
const addPosts = (words, count) =>
	mongoJson(`
		const petra = db.builderprofiles.findOne({ handle: "${WRITER}" });
		const now = Date.now();
		const rows = Array.from({ length: ${count} }, (_, n) => ({
			_id: new ObjectId(), authorHandle: petra.handle, authorId: petra.userId,
			authorName: petra.displayName,
			body: "${words} " + (n + 1) + ": the glaze held at a slower cooling, " +
				"and the next batch goes in with two shelves less.",
			createdAt: new Date(now - n * 10), deletedAt: null, likedBy: [],
			ownerPublic: true, replyCount: 0, replyToId: null, rootId: null,
			status: "published", tags: [], target: null, type: "discussion",
			uniqueViewCount: 0, updatedAt: new Date(now - n * 10), viewCount: 0,
		}));
		db.communityposts.insertMany(rows);
		JSON.stringify(rows.map((row) => String(row._id)));
	`);

const keptOnAccount = () =>
	mongoJson(`
		const { userId } = db.builderprofiles.findOne({ handle: "${READER}" });
		JSON.stringify(db.feedreadings.findOne({ tab: "recent", userId }));
	`);

/** The place of the account, once it is there, with this newest post seen. */
async function placeOf(page, newestId) {
	const end = Date.now() + 10_000;
	const isIn = (place) => place && (!newestId || place.newestId === newestId);
	let place = keptOnAccount();
	while (!isIn(place)) {
		assert.ok(
			Date.now() < end,
			`the account keeps ${place?.newestId}, not ${newestId ?? "a place"}`
		);
		await page.waitForTimeout(500);
		place = keptOnAccount();
	}
	return place;
}

const rowOf = (page, id) => page.locator(`[data-reading-row="post-${id}"]`);
const button = (page) =>
	page.getByRole("button", { name: "Continue where you left off" });
const offer = (page) => page.locator("[data-continue-reading]");
const line = (page) => page.locator("[data-caught-up]");
const between = (page) =>
	page.getByRole("button", { name: "Show the posts in between" });
const topOf = (page) =>
	page.evaluate(() => document.querySelector("main").scrollTop);

/** Where a row is under the top of the view. */
const spotOf = (page, id) =>
	rowOf(page, id).evaluate((row) => {
		const main = document.querySelector("main").getBoundingClientRect();
		return Math.round(row.getBoundingClientRect().top - main.top);
	});

const center = (row) =>
	row.evaluate((element) => element.scrollIntoView({ block: "center" }));

/**
 * The reader takes the page over. A row they landed on is held in place for a
 * moment, until a wheel, a finger or a key.
 */
const takeOver = (page) =>
	page.evaluate(() => window.dispatchEvent(new Event("wheel")));

/** Reads down the rows the way a person does, a stop at a time. */
async function readDown(page, ids) {
	for (const id of ids) {
		await center(rowOf(page, id));
		await page.waitForTimeout(READ_MS);
	}
}

/** On to another page. */
async function leave(open) {
	await open("/deals");
}

/** An hour goes by: what this browser keeps of the visit gets older. */
const waitAnHour = (page) =>
	page.evaluate((key) => {
		const kept = JSON.parse(localStorage.getItem(key));
		for (const visit of Object.values(kept.visits)) {
			visit.seenAt -= 3_600_000;
		}
		localStorage.setItem(key, JSON.stringify(kept));
	}, KEY);

/** The post is under the top of the view, and the keyboard is on it. */
async function landedOn(page, id) {
	await rowOf(page, id).waitFor({ state: "attached" });
	const end = Date.now() + 8000;
	let at = await spotOf(page, id);
	while (Math.abs(at - LAND_PX) > 8) {
		assert.ok(Date.now() < end, `the post is ${at} px under the top`);
		await page.waitForTimeout(200);
		at = await spotOf(page, id);
	}
	const focused = await rowOf(page, id).evaluate((row) =>
		row.contains(document.activeElement)
	);
	assert.ok(focused, "the keyboard is not on the post");
	await offer(page).waitFor({ state: "detached" });
	await takeOver(page);
}

/** Opens a post and comes back: same spot, and no button inside a visit. */
async function thereAndBack(page, id) {
	await center(rowOf(page, id));
	await page.waitForTimeout(400);
	const before = await spotOf(page, id);
	const from = page.url();
	await rowOf(page, id).locator('a[href^="/posts/"]').first().click();
	await page.waitForURL(THREAD_ADDRESS);
	await page.waitForTimeout(800);
	await page.goBack();
	await page.waitForURL(from);
	await rowOf(page, id).waitFor();
	const end = Date.now() + 8000;
	let now = await spotOf(page, id);
	while (Math.abs(now - before) > 8) {
		assert.ok(Date.now() < end, `the post was at ${before}, is at ${now}`);
		await page.waitForTimeout(200);
		now = await spotOf(page, id);
	}
	assert.equal(await offer(page).count(), 0, "Back offers the button");
}

/** The same picture on an iPad, from the wide views. */
async function onIpad({ page, view }, take) {
	if (view.width > 1000) {
		await page.setViewportSize(IPAD);
		await take();
		await page.setViewportSize({ height: view.height, width: view.width });
		await page.waitForTimeout(400);
	}
}

/** The line stands right above this row. */
async function lineOver(page, id) {
	await rowOf(page, id).waitFor({ state: "attached" });
	const under = await line(page).evaluate(
		(element) => element.nextElementSibling?.dataset.readingRow
	);
	assert.equal(under, `post-${id}`, "the line stands above another row");
}

/** The ids of the first view, for the scenes that go on from it. */
let first = [];

export const scenes = [
	{
		as: "yara",
		name: "same-device",
		play: async ({ open, page, shot, view }) => {
			forget();
			first = addPosts("Kiln note", 30);
			await open("/?sort=recent");
			await rowOf(page, first[0]).waitFor();
			assert.equal(await offer(page).count(), 0, "a button on visit one");
			assert.equal(await line(page).count(), 0, "a line on visit one");
			await readDown(
				page,
				[0, 3, 6, 9, 12].map((n) => first[n])
			);
			await thereAndBack(page, first[12]);
			await leave(open);
			let place = await placeOf(page, first[0]);
			assert.ok(
				first.indexOf(place.stoppedId) >= 12,
				`stopped at row ${first.indexOf(place.stoppedId)}`
			);

			// Back within the same visit: nothing is new, and the newest post seen
			// moves up.
			const [slip] = addPosts("Slip note", 12);
			await open("/?sort=recent");
			await page.waitForTimeout(READ_MS);
			assert.equal(await line(page).count(), 0, "a line in one visit");
			assert.equal(await offer(page).count(), 0, "a button in one visit");
			await leave(open);
			const { stoppedId } = place;
			place = await placeOf(page, slip);
			assert.equal(place.stoppedId, stoppedId);
			await waitAnHour(page);

			addPosts("Glaze note", 12);
			await open("/?sort=recent");
			await button(page).waitFor();
			await shot("1-button");
			await onIpad({ page, view }, () => shot("1-button-ipad"));
			await button(page).click();
			await landedOn(page, place.stoppedId);
			await shot("2-landed");
			await onIpad({ page, view }, () => shot("2-landed-ipad"));

			await lineOver(page, slip);
			await center(line(page));
			await shot("3-caught-up");
			await onIpad({ page, view }, () => shot("3-caught-up-ipad"));
			await thereAndBack(page, first[2]);
			await leave(open);
		},
	},
	{
		as: "yara",
		name: "second-device",
		play: async ({ open, page, shot }) => {
			const place = await placeOf(page);
			addPosts("Wheel note", 8);
			await open("/?sort=recent");
			await button(page).waitFor();
			// The keyboard gets there too.
			await button(page).focus();
			await page.keyboard.press("Enter");
			await landedOn(page, place.stoppedId);
			await shot("4-second-device");
			await thereAndBack(page, place.stoppedId);
			await leave(open);
		},
	},
	{
		as: "yara",
		name: "deleted-post",
		play: async ({ open, page, shot }) => {
			const place = await placeOf(page);
			const next = mongoJson(`
				db.communityposts.updateOne(
					{ _id: ObjectId("${place.stoppedId}") },
					{ $set: { deletedAt: new Date() } }
				);
				const { authorId } = db.communityposts.findOne({ _id: ObjectId("${place.stoppedId}") });
				JSON.stringify(String(db.communityposts
					.find({ authorId, createdAt: { $lte: ISODate("${place.stoppedAt}") }, deletedAt: null })
					.sort({ createdAt: -1 }).limit(1).next()._id));
			`);
			addPosts("Clay note", 8);
			await open("/?sort=recent");
			await button(page).click();
			await landedOn(page, next);
			assert.equal(await rowOf(page, place.stoppedId).count(), 0);
			await shot("5-deleted-post");
			await leave(open);
		},
	},
	{
		as: "yara",
		name: "few-new",
		play: async ({ open, page, shot, view }) => {
			forget();
			first = addPosts("Kiln note", 30);
			await open("/?sort=recent");
			await readDown(
				page,
				[0, 4, 8].map((n) => first[n])
			);
			await leave(open);
			await placeOf(page);
			await waitAnHour(page);
			addPosts("Raku note", 3);
			await open("/?sort=recent");
			await line(page).waitFor({ state: "attached" });
			assert.equal(await offer(page).count(), 0, "a button for three posts");
			await lineOver(page, first[0]);
			await center(line(page));
			await shot("6-few-new");
			await onIpad({ page, view }, () => shot("6-few-new-ipad"));
			await leave(open);
		},
	},
	{
		as: "yara",
		name: "x",
		play: async ({ open, page, shot }) => {
			// The count of the pill says there are three more.
			await page.route("**/api/community/feed/new?*", async (route) => {
				const response = await route.fetch();
				const json = { ...(await response.json()), count: 3 };
				await route.fulfill({ json, response });
			});
			const pill = page.getByRole("button", { name: "3 new posts" });
			addPosts("Ash note", 8);
			await open("/?sort=recent");
			await button(page).waitFor();
			// It counts every 45 seconds, and at once as the window comes back.
			const counted = page.waitForResponse("**/api/community/feed/new?*");
			await page.evaluate(() =>
				document.dispatchEvent(new Event("visibilitychange"))
			);
			await counted;
			await page.waitForTimeout(300);
			assert.equal(await pill.count(), 0, "the pill is beside the button");
			await offer(page).getByRole("button", { name: "Close" }).click();
			await offer(page).waitFor({ state: "detached" });
			await pill.waitFor();
			await shot("7-after-x");
			await page.reload();
			await line(page).waitFor({ state: "attached" });
			assert.equal(await offer(page).count(), 0, "the button came back");

			// On the next visit it is there again, and goes as the reader scrolls.
			await leave(open);
			await waitAnHour(page);
			addPosts("Lustre note", 8);
			await open("/?sort=recent");
			await button(page).waitFor();
			await page.evaluate(() => {
				const main = document.querySelector("main");
				main.scrollTop += main.clientHeight * 1.2;
			});
			await offer(page).waitFor({ state: "detached" });
			await leave(open);
		},
	},
	{
		name: "signed-out",
		play: async ({ context, open, page, shot, site }) => {
			forget();
			first = addPosts("Kiln note", 30);
			await open("/?sort=recent");
			await readDown(
				page,
				[0, 4, 8].map((n) => first[n])
			);
			await leave(open);
			const kept = () =>
				page.evaluate(
					(key) => JSON.parse(localStorage.getItem(key)).places.recent,
					KEY
				);
			const place = await kept();
			assert.equal(place.newest.id, first[0]);
			assert.equal(keptOnAccount(), null);
			await waitAnHour(page);
			addPosts("Slip note", 8);
			await open("/?sort=recent");
			await button(page).click();
			await landedOn(page, place.stopped.id);
			await shot("8-signed-out");
			await leave(open);

			// Signing in sends the place of the browser, once.
			const last = await kept();
			await context.addCookies(
				[...site.people.yara.cookies].map(([name, value]) => ({
					name,
					url: WEB,
					value,
				}))
			);
			await open("/?sort=recent");
			const sent = await placeOf(page);
			assert.deepEqual(
				[sent.newestId, sent.stoppedId],
				[last.newest.id, last.stopped.id]
			);
			assert.equal(await kept(), undefined, "the browser still keeps it");
			await leave(open);
		},
	},
	{
		as: "yara",
		name: "far-down",
		play: async ({ open, page, shot, view }) => {
			forget();
			first = addPosts("Kiln note", 30);
			await open("/?sort=recent");
			await readDown(
				page,
				[0, 4, 8].map((n) => first[n])
			);
			await leave(open);
			const { stoppedId } = await placeOf(page);
			await waitAnHour(page);
			addPosts("Firing note", 320);
			await open("/?sort=recent");
			await button(page).click();
			await landedOn(page, stoppedId);
			await between(page).waitFor();
			await center(between(page));
			await shot("9-far-down");
			await onIpad({ page, view }, () => shot("9-far-down-ipad"));

			const rows = page.locator("[data-reading-row]");
			// Each tap brings a page, and the reader stays where they are.
			const taps = view.name === "1440-light" ? 20 : 2;
			for (let tap = 1; tap <= taps && (await between(page).count()); tap++) {
				const loaded = await rows.count();
				await center(between(page));
				const before = await spotOf(page, stoppedId);
				await between(page).click();
				const end = Date.now() + 15_000;
				while ((await rows.count()) === loaded) {
					assert.ok(Date.now() < end, `tap ${tap} loaded nothing`);
					await page.waitForTimeout(100);
				}
				await page.waitForTimeout(300);
				const now = await spotOf(page, stoppedId);
				assert.ok(
					Math.abs(now - before) <= 8,
					`after tap ${tap} the post went from ${before} to ${now}`
				);
			}
			if (taps > 2) {
				assert.equal(await between(page).count(), 0, "the gap stays open");
				const keys = await rows.evaluateAll((all) =>
					all.map((row) => row.dataset.readingRow)
				);
				assert.equal(new Set(keys).size, keys.length, "a row shows twice");
				await lineOver(page, first[0]);
			}
			await thereAndBack(page, stoppedId);
			assert.ok((await topOf(page)) > 0);
			forget();
		},
	},
];
