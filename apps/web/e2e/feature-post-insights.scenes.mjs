// How one's own post does (#245): the insights on its page, who liked it, the
// page with all numbers, and Top or Newest replies, with made-up numbers.

import assert from "node:assert/strict";
import { row } from "./feature-dock.steps.mjs";
import { mongoJson } from "./real-site.stack.mjs";

const LIKERS = 33;
const BROWSER =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** Posts of Ada of every age, with views, visits, likers and replies. */
export function prepare({ post }) {
	return mongoJson(`
		const DAY = 86400000;
		const now = Date.now();
		const ago = (days) => new Date(now - days * DAY);
		const base = db.communityposts.findOne({ _id: ObjectId(${JSON.stringify(post)}) });
		const answer = db.communityposts.findOne({ authorHandle: "bo-harbour", type: "reply" });
		const bo = db.builderprofiles.findOne({ handle: "bo-harbour" });
		const likers = Array.from({ length: ${LIKERS} }, (_, nr) => ({
			...bo, _id: new ObjectId(), createdAt: ago(9), handle: "reader-" + (nr + 1),
			displayName: nr === 1 ? "A Reader With Quite A Long Name Who Reads Every Long Log" : "Reader " + (nr + 1),
			headline: nr === 1 ? "Reads long logs of agents all day and writes down what went wrong in each of them" : nr % 3 ? "Reads logs" : "",
			userId: String(new ObjectId()),
		}));
		db.builderprofiles.insertMany(likers);
		const views = [];
		const view = (targetId, nr, at) => views.push({
			kind: "post", targetId, userId: null, ipHash: "made-up-pi-" + nr,
			dedupKey: "made-up-pi-" + views.length, createdAt: at, updatedAt: at,
		});
		const hourOf = (time) => new Date(Math.floor(time / 3600000) * 3600000);
		const make = (days, body, total, visits, follows, extra = {}) => {
			const one = { ...base, _id: new ObjectId(), body, createdAt: ago(days), likedBy: [], replyCount: 0,
				tags: [], uniqueViewCount: Math.ceil(total * 0.7), updatedAt: ago(days), viewCount: total, ...extra };
			db.communityposts.insertOne(one);
			for (let nr = 0; nr < total; nr += 1) {
				view(one._id, nr % Math.max(1, one.uniqueViewCount),
					new Date(one.createdAt.getTime() + ((nr + 1) / (total + 1)) ** 3 * days * DAY));
			}
			for (const [kind, count] of [["profile", visits], ["follow", follows]]) {
				if (count) {
					db.postvisits.insertOne({ count, hour: hourOf(one.createdAt.getTime() + Math.min(days / 2, 1) * DAY), kind, postId: one._id });
				}
			}
			return one;
		};
		const old = make(120, "An old one, from before the reader could read more than one file.", 0, 0, 0,
			{ uniqueViewCount: 900, viewCount: 1234 });
		// Counting began long before the others were posted.
		view(old._id, 1, ago(80));
		db.postvisits.insertOne({ count: 1, hour: hourOf(now - 80 * DAY), kind: "profile", postId: old._id });
		for (const [days, total, visits, follows] of [[41, 60, 9, 2], [30, 90, 12, 3], [21, 75, 6, 1], [12, 110, 14, 4]]) {
			make(days, "Day " + days + " of the reader.", total, visits, follows);
		}
		const busy = make(3, "The log reader now reads a whole night of agent runs at once, marks every step that failed and says in one line why. It took three tries to get the marks right, and the long lines were the hard part.",
			240, 21, 1, { likedBy: [...likers.map((one) => one.userId), "made-up-hidden-1", "made-up-hidden-2"] });
		const quiet = make(0.02, "Nobody saw this one yet.", 0, 0, 0);
		const reply = (parent, nr, body, likes, hours, replyCount = 0) => {
			const one = { ...answer, _id: new ObjectId(), body, createdAt: new Date(busy.createdAt.getTime() + hours * 3600000),
				likedBy: likers.slice(0, likes).map((liker) => liker.userId), replyCount,
				replyToId: String(parent), rootId: String(busy._id), target: null };
			const { displayName, handle, userId } = likers[nr % likers.length];
			Object.assign(one, { authorHandle: handle, authorId: userId, authorName: displayName });
			db.communityposts.insertOne(one);
			return one;
		};
		const answers = Array.from({ length: 23 }, (_, nr) =>
			reply(busy._id, nr, nr === 22 ? "The newest answer." : "Answer " + (nr + 1) + ". It read mine well.", nr === 4 ? 12 : nr % 3, nr + 1, nr === 4 ? 5 : 0));
		db.communityposts.updateOne({ _id: answers[4]._id }, { $set: { body: "The most liked answer." } });
		for (let nr = 0; nr < 5; nr += 1) {
			reply(answers[4]._id, nr + 8, "And on that, " + (nr + 1) + ".", 0, 30 + nr);
		}
		db.communityposts.updateOne({ _id: busy._id }, { $set: { replyCount: 23 } });
		db.contentviews.insertMany(views);
		JSON.stringify({ busy: String(busy._id), old: String(old._id), quiet: String(quiet._id) })`);
}

/** The card is drawn beside the post and under it; one of them shows. */
const card = (page) =>
	page
		.getByRole("region", { exact: true, name: "Insights" })
		.filter({ visible: true });
const into = (locator, block = "start") =>
	locator.evaluate((node, how) => node.scrollIntoView({ block: how }), block);
const sorts = (page) => page.getByLabel("Sort the replies");
const replies = (page) =>
	page.getByRole("list", { exact: true, name: "Replies" });
const first = async (page, words) => {
	await page.waitForFunction(
		(text) =>
			document
				.querySelector("ol[aria-label=Replies] > li")
				?.textContent.includes(text),
		words
	);
};

async function activity(page) {
	await page
		.getByRole("button", { name: "View activity" })
		.filter({ visible: true })
		.first()
		.click();
	const sheet = page.getByRole("dialog").filter({ hasText: "Post activity" });
	await sheet.waitFor();
	return sheet;
}

export const scenes = [
	{
		as: "ada",
		name: "own-post",
		play: async ({ open, page, shot, site, view }) => {
			await open(`/posts/${site["post-insights"].busy}`);
			await card(page).waitFor();
			await shot("1-own-post");
			await into(card(page), "center");
			await card(page).getByText("Higher").first().waitFor();
			await shot("2-card");
			const chart = card(page).locator("svg").last();
			await chart.hover();
			await shot("3-chart-under-the-pointer");
			const sheet = await activity(page);
			await sheet.getByText("Reader 33", { exact: true }).waitFor();
			await shot("4-activity");
			await into(sheet.getByRole("button", { name: "Show more" }), "end");
			await shot("5-activity-end");
			await sheet.getByRole("button", { name: "Show more" }).click();
			const note = sheet.getByText("2 likes are from people without");
			await into(note, "end");
			await sheet.getByText("Reader 1", { exact: true }).waitFor();
			await shot("6-activity-all");
			if (view.width < 500) {
				await page.goBack();
			} else {
				await page.keyboard.press("Escape");
			}
			await sheet.waitFor({ state: "hidden" });
			assert.match(page.url(), /\/posts\/[a-f\d]+$/);
			const again = await activity(page);
			await again.getByRole("link", { name: /Insights/ }).click();
			await page.waitForURL(/\/stats/);
			await page.getByRole("heading", { name: "Post insights" }).waitFor();
			await shot("7-all-insights");
			await into(page.getByText("Views over time").last());
			await shot("8-over-time");
			await into(page.getByText("Views per day").last());
			await shot("9-per-day");
			await page.goBack();
			await page.waitForURL(/\/posts\/[a-f\d]+$/);
		},
	},
	{
		as: "ada",
		name: "young-and-old",
		play: async ({ open, page, shot, site }) => {
			const { old, quiet } = site["post-insights"];
			await open(`/posts/${quiet}`);
			await into(card(page), "center");
			await shot("quiet-card");
			const sheet = await activity(page);
			await sheet.getByText("No likes yet.").waitFor();
			await shot("quiet-activity");
			await open(`/posts/${quiet}/stats`);
			await shot("quiet-stats");
			await open(`/posts/${old}`);
			await into(card(page), "center");
			await card(page)
				.getByText("The chart covers the first 90 days")
				.waitFor();
			await shot("old-card");
			await open(`/posts/${old}/stats`);
			await shot("old-stats");
			await open("/");
			// The site knows now whose posts these are.
			await page.locator('article a[href$="/stats"]').first().waitFor();
			await page
				.getByRole("button", { name: /^More for Ada Lantern's post$/ })
				.first()
				.click();
			await row(page, "See stats").first().waitFor();
			await shot("menu");
			assert.equal(await row(page, "Report post").count(), 0);
		},
	},
	{
		as: "ada",
		context: { serviceWorkers: "block" },
		expected: ["/activity"],
		name: "activity-fails",
		play: async ({ open, page, shot, site }) => {
			let down = true;
			await page.route(/\/activity\?page=/, (route) =>
				down ? route.fulfill({ body: "{}", status: 500 }) : route.fallback()
			);
			await open(`/posts/${site["post-insights"].busy}`);
			const sheet = await activity(page);
			await sheet.getByRole("alert").waitFor();
			await shot("activity-failed");
			down = false;
			await sheet.getByRole("button", { name: "Try again" }).click();
			await sheet.getByText("Reader 33", { exact: true }).waitFor();
		},
	},
	{
		name: "sorting",
		play: async ({ open, page, shot, site }) => {
			await open(`/posts/${site["post-insights"].busy}`);
			assert.equal(await page.getByText("Only you can see").count(), 0);
			assert.equal(await page.getByText("View activity").count(), 0);
			await into(sorts(page));
			await first(page, "The most liked answer.");
			await shot("1-top");
			await replies(page)
				.getByRole("button", { name: /View \d+ more/ })
				.first()
				.click();
			await replies(page)
				.getByText("And on that, 5.", { exact: true })
				.waitFor();
			await shot("2-answers");
			await sorts(page).getByText("Newest").click();
			await first(page, "The newest answer.");
			assert.match(page.url(), /sort=newest/);
			await into(sorts(page));
			await shot("3-newest");
			await page.goBack();
			await first(page, "The most liked answer.");
			await page.goForward();
			await first(page, "The newest answer.");
			await page.reload();
			await first(page, "The newest answer.");
			const more = page
				.getByRole("button", { name: "View 3 more replies" })
				.last();
			await into(more, "center");
			await shot("4-more");
			await more.click();
			await replies(page)
				.getByText("Answer 1. It read mine well.", { exact: true })
				.waitFor();
			// By keyboard, too.
			await into(sorts(page));
			await sorts(page)
				.getByText("Newest")
				.focus()
				.catch(() => null);
			await page.keyboard.press("Shift+Tab");
			await page.keyboard.press("Enter");
			await first(page, "The most liked answer.");
		},
	},
	{
		as: "bo",
		name: "not-yours",
		play: async ({ open, page, shot, site }) => {
			const { busy } = site["post-insights"];
			await open(`/posts/${busy}/stats`);
			assert.equal(await page.getByText("Views per day").count(), 0);
			await shot("someone-elses-stats");
			await site.people.bo.call(
				"GET",
				`/post-insights/${busy}`,
				undefined,
				[403]
			);
		},
	},
	{
		as: "cy",
		context: { userAgent: BROWSER },
		name: "visit-and-follow",
		play: async ({ open, page, shot, site, view }) => {
			const { busy } = site["post-insights"];
			const numbers = async () =>
				(await site.people.ada.call("GET", `/post-insights/${busy}`)).metrics;
			// The view before ends with a click whose request may not be through.
			await site.people.cy.call("DELETE", "/follows/person/ada");
			const before = await numbers();
			await open(`/posts/${busy}`);
			await page
				.locator('[data-post-id] a[href="/people/ada"]')
				.first()
				.click();
			await page.waitForURL(/\/people\/ada/);
			const follow = page
				.getByRole("button", { name: /^Follow\b/ })
				.filter({ visible: true })
				.first();
			await follow.waitFor();
			await shot("1-profile-from-post");
			await follow.click();
			await page
				.getByRole("button", { name: /^Following\b/ })
				.filter({ visible: true })
				.first()
				.waitFor();
			await shot("2-followed");
			const now = await numbers();
			// A person counts once for a post, however often they follow.
			const more = view.name === "1440-light" ? 1 : 0;
			assert.equal(now.follows.value, before.follows.value + more);
			assert.ok(now.profileVisits.value >= before.profileVisits.value);
			await page
				.getByRole("button", { name: /^Following\b/ })
				.filter({ visible: true })
				.first()
				.click();
			await follow.waitFor();
		},
	},
];
