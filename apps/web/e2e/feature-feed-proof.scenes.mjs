// What the live site cannot show without a public post or an outage: the
// reader keeps the place after a post (#429), and a feed that could not load
// says so and can be tried again (#482). Everything here is made up.

import assert from "node:assert/strict";
import { editorOf, openDock, send } from "./feature-dock.steps.mjs";
import { mongo, startApi, stopApi } from "./real-site.stack.mjs";

/** The API stops and starts again here, so no other feature plays beside it. */
export const alone = true;

const NOTE = "Pier logbook";
const NEW_POST = "The ferry left early";
const NOTES = 45;
const TRIES = 3;
/** As the other features have it, so the page asks nothing that is off. */
const SWITCHES = {
	OUTSIDE: "true",
	SOCIAL_LINKS_ENABLED: "true",
	SOCIAL_LINKS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
};
const FAILED = "The feed could not load. Try again";
/** What a browser says while the API is away. */
const AWAY = ["localhost:3000", "answered 5", "Could not connect", "fetch"];

/** Pia writes, and has 45 old posts to read past. */
export async function prepare({ people }) {
	const Person = people.ada.constructor;
	const pia = new Person("Pia Breakwater", "pia-breakwater");
	await pia.join();
	await pia.profile();
	mongo(`
		const pia = db.builderprofiles.findOne({ handle: "${pia.handle}" });
		for (let n = 1; n <= ${NOTES}; n++) {
			const at = new Date(Date.now() - (30 + n) * 86400000);
			db.communityposts.insertOne({
				authorHandle: pia.handle, authorId: pia.userId, authorName: pia.displayName,
				body: "${NOTE} " + n, createdAt: at, deletedAt: null, likedBy: [],
				ownerPublic: true, replyCount: 0, replyToId: null, rootId: null,
				status: "published", tags: [], target: null, type: "discussion",
				uniqueViewCount: 0, updatedAt: at, viewCount: 0,
			});
		}
	`);
	Object.assign(people, { pia });
}

const forget = () =>
	mongo(`
		db.communityposts.deleteMany({ body: { $regex: "^${NEW_POST}" } });
		db.public_write_budgets.deleteMany({});
	`);

/**
 * A post of this minute. The notes are old: the posts other features leave
 * behind push them off the first page, and this one still stands on it.
 */
function writeFresh(words) {
	mongo(`
		const note = db.communityposts.findOne({ body: "${NOTE} 1" });
		const at = new Date();
		db.communityposts.insertOne({
			...note, _id: new ObjectId(), body: "${words}", createdAt: at, updatedAt: at,
		});
	`);
}

const wordsOf = (page, words) =>
	page.locator("main").getByText(words, { exact: true }).first();

const noteOf = (page, n) =>
	page.locator("main").getByText(`${NOTE} ${n}`, { exact: true }).first();

/** Reads on until the row is there. */
async function readTo(page, n) {
	const end = Date.now() + 40_000;
	while ((await noteOf(page, n).count()) === 0) {
		assert.ok(Date.now() < end, `the feed did not load up to note ${n}`);
		await page.locator("main").evaluate((area) => {
			const rows = [...area.querySelectorAll('[href^="/posts/"]')].filter(
				(row) => !row.closest("aside")
			);
			const low = (row) => row.getBoundingClientRect().bottom;
			rows
				.toSorted((one, other) => low(one) - low(other))
				.at(-1)
				?.scrollIntoView({ block: "end" });
		});
		await page.waitForTimeout(250);
	}
}

/** The row at the top of the view, and where it is on screen. */
async function readRow(page) {
	const row = await page.locator("main").evaluateHandle((area) => {
		const top = area.getBoundingClientRect().top;
		return [...area.querySelectorAll("article")].find(
			(it) => it.getBoundingClientRect().bottom > top
		);
	});
	const at = () =>
		row.evaluate((it) =>
			it.isConnected ? it.getBoundingClientRect().top : Number.NaN
		);
	return { at, before: await at() };
}

/** Recent, as opened, or by its tab after another one. */
async function openRecent({ byTab, open, page }) {
	await open("/?sort=recent");
	if (byTab) {
		const tabs = page.getByRole("navigation", { name: "Sort the feed" });
		for (const name of ["For you", "Recent"]) {
			await tabs.getByRole("link", { exact: true, name }).click();
			await page.waitForTimeout(1500);
		}
	}
}

async function post(page, words) {
	const dock = await openDock(page);
	await editorOf(dock).click();
	await page.keyboard.insertText(words);
	await send(dock);
}

const tryAgain = (page, name) =>
	page.locator("main").getByRole("button", { name });

export const scenes = [
	{
		as: "pia",
		name: "place-after-a-post",
		play: async ({ open, page, shot, view }) => {
			forget();
			for (let turn = 1; turn <= TRIES; turn++) {
				await openRecent({ byTab: turn > 1, open, page });
				await readTo(page, 25);
				// The first post on a page that was just opened, then a second one.
				for (const n of [12, 20]) {
					await noteOf(page, n).evaluate((it) =>
						it.scrollIntoView({ block: "center" })
					);
					await page.waitForTimeout(600);
					const words = `${NEW_POST}, ${view.name} ${turn} ${n}`;
					const row = await readRow(page);
					await post(page, words);
					await page
						.locator("main")
						.getByText(words)
						.first()
						.waitFor({ state: "attached" });
					await page.waitForTimeout(1500);
					const moved = Math.round((await row.at()) - row.before);
					const said = `try ${turn}, note ${n}: the row being read moved ${moved} px`;
					console.log(`feed-proof ${view.name} ${said}`);
					if (turn === 1) {
						await shot(`1-after-post-at-note-${n}`);
					}
					assert.ok(await noteOf(page, 25).count(), `rows are gone: ${said}`);
					assert.ok(Math.abs(moved) <= 4, said);
				}
				forget();
			}
		},
	},
	{
		as: "pia",
		expected: AWAY,
		name: "first-page-failed",
		play: async ({ open, page, shot, view }) => {
			forget();
			const fresh = `${NEW_POST}, first page ${view.name}`;
			writeFresh(fresh);
			try {
				await stopApi();
				await open("/?sort=recent");
				await tryAgain(page, FAILED).waitFor();
				await shot("2-nothing-loaded");
				assert.equal(await page.getByText("No posts yet").count(), 0);
			} finally {
				await startApi(SWITCHES);
			}
			await tryAgain(page, FAILED).click();
			await wordsOf(page, fresh).waitFor({ state: "attached" });
			await tryAgain(page, FAILED).waitFor({ state: "hidden" });
			await shot("3-after-try-again");
			forget();
		},
	},
	{
		as: "pia",
		expected: AWAY,
		name: "refresh-after-a-post-failed",
		play: async ({ open, page, shot, view }) => {
			forget();
			await open("/?sort=recent");
			await readTo(page, 25);
			const words = `${NEW_POST}, ${view.name}`;
			let stopped = false;
			// The post is saved, and the API goes away before the page asks again.
			await page.route("**/api/community/feed", async (route) => {
				if (route.request().method() !== "POST" || stopped) {
					await route.fallback();
					return;
				}
				const response = await route.fetch();
				stopped = true;
				await stopApi();
				await route.fulfill({ response });
			});
			try {
				await post(page, words);
				const end = Date.now() + 20_000;
				while (!stopped) {
					assert.ok(Date.now() < end, "the post was not sent");
					await page.waitForTimeout(200);
				}
				await page.waitForTimeout(4000);
				await shot("4-after-a-failed-refresh");
				assert.ok(await noteOf(page, 1).count(), "the first rows are gone");
				assert.ok(await noteOf(page, 25).count(), "the later rows are gone");
			} finally {
				await startApi(SWITCHES);
			}
			await open("/?sort=recent");
			await page.locator("main").getByText(words).first().waitFor();
			forget();
		},
	},
	{
		as: "pia",
		expected: ["answered 5"],
		name: "one-half-failed",
		play: async ({ open, page, shot, view }) => {
			forget();
			const fresh = `${NEW_POST}, one half ${view.name}`;
			writeFresh(fresh);
			// A view that cannot be read stands in for the news.
			mongo(`
				db.news.renameCollection("news_kept");
				db.createView("news", "news_kept", [{ $addFields: { status: { $toInt: "no number" } } }]);
			`);
			try {
				await open("/?sort=recent");
				await wordsOf(page, fresh).waitFor({ state: "attached" });
				await shot("5-news-failed");
			} finally {
				mongo('db.news.drop(); db.news_kept.renameCollection("news");');
			}
			const again = tryAgain(page, /Try again$/);
			if (await again.count()) {
				await again.click();
			}
			await page
				.locator('main [href^="/news/"]:not(aside *)')
				.first()
				.waitFor({ state: "attached" });
			await shot("6-news-after-try-again");
			forget();
		},
	},
];
