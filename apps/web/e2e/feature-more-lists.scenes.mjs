// More lists that lost their place or hid a failure: news after
// a change of filter, the pages of the challenges, an event the API cannot
// read, the link that opens the form to host, and "Show more" when the next
// page does not come. Everything here is made up.

import assert from "node:assert/strict";
import { mongo, mongoJson } from "./real-site.stack.mjs";

/** While one event is broken, no other page with a list of events loads. */
export const alone = true;

/** The history of the AI panel is only there while the chat is on. */
export const switches = { OPENCODE_API_KEY: "made-up-for-the-test" };

/** Behind the site's service worker, requests cannot be stopped here. */
const NO_WORKER = { serviceWorkers: "block" };
const FAILS = ["answered 500", "Something went wrong", "console:"];
const STORY = "Rope ladder";
const RACE = "Tide race";
const HOST = "/events?host=true";

/** 60 old updates, 30 challenges to come and a past one. */
export function prepare(site) {
	mongo(`
		const day = 86400000;
		db.news.insertMany(Array.from({ length: 60 }, (_, n) => {
			const posted = new Date(Date.now() - (100 + n) * day);
			const url = "https://example.com/rope-ladder-" + n;
			return {
				category: "update", createdAt: posted, ingestedAt: posted, postedAt: posted,
				source: { kind: "feed" }, sourceKey: url, sourceName: "Example", sourceUrl: url,
				status: "published", summary: "A made-up story about a ladder.",
				title: "${STORY} " + n, topics: ["agents"], updatedAt: posted,
			};
		}));
	`);
	return mongoJson(`
		const day = 86400000;
		const { _id, ...event } = db.buildevents.findOne({ _id: ObjectId("${site.catalog.event}") });
		db.buildevents.insertMany(Array.from({ length: 30 }, (_, n) => ({
			...event, participantIds: [], title: "${RACE} " + n,
			startsAt: new Date(Date.now() + (40 + n) * day),
			endsAt: new Date(Date.now() + (41 + n) * day),
		})));
		const past = db.buildevents.insertOne({
			...event, participantIds: [], title: "Unreadable race",
			startsAt: new Date(Date.now() - 9 * day), endsAt: new Date(Date.now() - 8 * day),
		}).insertedId;
		JSON.stringify(String(past));
	`);
}

/**
 * Makes an event the API cannot read, or readable again. While it is broken
 * no list with it loads, the admin's included, so only for a moment.
 */
const setBroken = (id, broken) =>
	mongo(
		`db.buildevents.updateOne({ _id: ObjectId("${id}") }, { $set: { participantIds: ${broken ? "null" : "[]"} } })`
	);

/** The box in place of an empty list. */
const boxed = (page, title) =>
	page.locator('[data-slot="empty-title"]').filter({ hasText: title });
const failed = (page, words) =>
	page.getByRole("alert").filter({ hasText: words }).first();
const button = (page, name) => page.getByRole("button", { exact: true, name });

/**
 * Answers this address itself: `isNext` tells the request for a next page,
 * which fails until `mend()`, and `change` edits the answer to the first one.
 */
async function breakNext(page, address, { change, isNext }) {
	let broken = true;
	await page.route(address, async (route) => {
		if (isNext(route.request())) {
			await (broken
				? route.fulfill({ json: { error: "Made-up failure" }, status: 500 })
				: route.continue());
			return;
		}
		const response = await route.fetch({ maxRetries: 3 });
		await route.fulfill({ json: change(await response.json()), response });
	});
	return () => {
		broken = false;
	};
}

export const scenes = [
	{
		name: "news-filter",
		play: async ({ open, page, shot }) => {
			await open("/news");
			const stories = page
				.locator("main")
				// Its name ends with "(opens in a new tab)".
				.getByRole("heading", { name: new RegExp(`^${STORY} \\d+ `) });
			const last = stories.filter({ hasText: `${STORY} 59` });
			const end = Date.now() + 15_000;
			while ((await last.count()) === 0) {
				assert.ok(Date.now() < end, "the second page did not come");
				await stories.last().evaluate((node) => node.scrollIntoView());
				await page.waitForTimeout(300);
			}
			const kinds = page.getByRole("navigation", { name: "Kinds of news" });
			await kinds.getByRole("link", { name: "Research" }).click();
			await page.waitForURL((url) => url.search.includes("category=research"));
			await kinds
				.locator('[aria-current="page"]', { hasText: "Research" })
				.waitFor();
			await page.waitForTimeout(500);
			assert.equal(await stories.count(), 0, "updates under Research");
			await shot("1-news-research");
		},
	},
	{
		expected: FAILS,
		name: "challenges",
		play: async ({ open, page, shot, site }) => {
			await open("/events?q=Tide+race");
			const races = page
				.locator("main")
				.getByRole("heading", { name: new RegExp(`^${RACE} \\d+$`) });
			await races.first().waitFor();
			const first = await races.count();
			const pager = page.getByRole("navigation", { name: "Pages" });
			await pager.scrollIntoViewIfNeeded();
			await shot("2-challenges-pager");
			await pager.getByRole("link", { name: "Next" }).click();
			await pager.getByText("Page 2 of 2").waitFor();
			assert.equal(first + (await races.count()), 30, "challenges on 2 pages");
			await open("/events?q=zzqx");
			await boxed(page, "No challenges fit these filters").waitFor();
			await shot("3-challenges-no-match");
			// One of the past ones cannot be read, so the API answers with 500.
			const unreadable = site["more-lists"];
			setBroken(unreadable, true);
			try {
				await open("/events?window=past");
				await failed(page, "The challenges did not load").waitFor();
				await shot("4-challenges-failed");
				await open(`/events/${unreadable}`);
				await button(page, "Retry").first().waitFor();
				await shot("5-one-challenge-failed");
			} finally {
				setBroken(unreadable, false);
			}
		},
	},
	{
		name: "host-visitor",
		play: async ({ open, page }) => {
			await open(HOST);
			await page.waitForURL((url) => url.pathname === "/login");
			assert.equal(new URL(page.url()).searchParams.get("redirect"), HOST);
		},
	},
	{
		as: "bo",
		name: "host-member",
		play: async ({ open, page, shot }) => {
			await open(HOST);
			const form = page.getByRole("heading", {
				name: "Host something worth building for",
			});
			await form.waitFor();
			await shot("6-host-form");
			await button(page, "Close event form").click();
			await form.waitFor({ state: "hidden" });
			assert.equal(new URL(page.url()).search, "");
		},
	},
	{
		as: "bo",
		expected: ["answered 409", "console:"],
		name: "taken-handle",
		play: async ({ open, page, shot }) => {
			await open("/people/bo-harbour");
			await button(page, "Edit profile").first().click();
			await page.getByLabel("Profile handle").fill("ada");
			await button(page, "Save profile").click();
			await page
				.locator("[data-sonner-toast]")
				.filter({ hasText: "That handle is already taken." })
				.first()
				.waitFor();
			await shot("7-taken-handle");
		},
	},
	{
		as: "ada",
		context: NO_WORKER,
		expected: FAILS,
		name: "for-you-more",
		play: async ({ open, page, shot }) => {
			const mend = await breakNext(page, "**/api/feed/for-you", {
				change: (answer) => ({ ...answer, more: true }),
				isNext: (request) => request.postDataJSON().exclude?.length > 0,
			});
			await open("/?sort=for-you");
			await button(page, "More for you").click();
			const problem = failed(page, "Could not load more for you.");
			await problem.waitFor();
			await problem.scrollIntoViewIfNeeded();
			await shot("8-for-you-failed");
			mend();
			await button(page, "Try again").click();
			await problem.waitFor({ state: "hidden" });
		},
	},
	{
		as: "ada",
		context: NO_WORKER,
		expected: FAILS,
		name: "insights-more",
		play: async ({ open, page, shot, view }) => {
			const mend = await breakNext(page, "**/api/account-insights/posts?*", {
				change: (answer) => ({ ...answer, total: answer.limit + 1 }),
				isNext: (request) => !request.url().includes("page=1&"),
			});
			await open("/insights");
			if (view.width < 500) {
				await button(page, "Your posts").click();
			}
			await button(page, "Show more").click();
			const problem = failed(page, "Could not load more of them.");
			await problem.waitFor();
			await problem.scrollIntoViewIfNeeded();
			await shot("9-insights-failed");
			mend();
			await button(page, "Try again").click();
			await problem.waitFor({ state: "hidden" });
		},
	},
	{
		as: "ada",
		context: NO_WORKER,
		expected: FAILS,
		name: "chats-more",
		play: async ({ open, page, shot }) => {
			const chat = {
				id: "made-up-chat",
				messageCount: 2,
				title: "How do I tie a bowline?",
				updatedAt: new Date().toISOString(),
			};
			await breakNext(page, "**/api/agent/conversations*", {
				change: () => ({ items: [chat], nextCursor: "made-up" }),
				isNext: (request) => request.url().includes("cursor="),
			});
			await open("/");
			await page.getByTestId("agent-launcher").click();
			const panel = page.getByRole("dialog", {
				exact: true,
				name: "Ask Update Night",
			});
			await panel.getByRole("link", { exact: true, name: "History" }).click();
			await button(panel, "Show more").click();
			await button(panel, "Try again").waitFor();
			await panel.getByText(chat.title).first().waitFor();
			await shot("10-chats-failed");
		},
	},
];
