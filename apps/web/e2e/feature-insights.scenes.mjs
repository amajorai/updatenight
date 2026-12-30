// The numbers of one's own profile (#262) and the posting streak (#132), with
// made-up posts and views of the past two months.

import { mongoJson } from "./real-site.stack.mjs";

/** Posts, views, likes, link clicks and follows of Ada; a short streak of Cy. */
export function prepare({ post }) {
	return mongoJson(`
		const DAY = 86400000;
		const now = Date.now();
		const ago = (days, hours = 0) => new Date(now - days * DAY - hours * 3600000);
		const dayOf = (date) => new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 10);
		const idOf = (email) => String(db.user.findOne({ email })._id);
		const ada = idOf("ada@example.com");
		const cy = idOf("cy-new@example.com");
		const base = db.communityposts.findOne({ _id: ObjectId(${JSON.stringify(post)}) });
		const copy = (authorId, days, body) => ({
			...base, _id: new ObjectId(), authorId, body, createdAt: ago(days), updatedAt: ago(days),
			likedBy: [], replyCount: 0,
		});
		const posts = [1, 2, 3, 6, 11, 12, 13, 14, 15, 16, 17, 25, 33, 41].map((days) =>
			copy(ada, days, "Day " + days + ". What the log reader found today, and what I changed because of it."));
		// Nothing of Cy today: their streak waits for a post.
		const waiting = [1, 2].map((days) => copy(cy, days, "Reading long log " + days + "."));
		db.communityposts.insertMany([...posts, ...waiting]);
		const profile = db.builderprofiles.findOne({ userId: ada });
		const views = [];
		const view = (kind, targetId, nr, at) => views.push({
			kind, targetId, userId: null, ipHash: "made-up-" + nr, dedupKey: "made-up-" + views.length,
			createdAt: at, updatedAt: at,
		});
		posts.forEach((one, at) => {
			const total = at === 3 ? 180 : 40 + ((at * 37) % 60);
			for (let nr = 0; nr < total; nr += 1) {
				// Most views come in the first days after a post.
				const later = ((nr / total) ** 3) * (now - one.createdAt.getTime() - 60000);
				view("post", one._id, (nr * 7 + at) % 140, new Date(one.createdAt.getTime() + later));
			}
			db.communityposts.updateOne({ _id: one._id }, { $set: { viewCount: total, uniqueViewCount: Math.min(total, 140) } });
		});
		for (let days = 0; days < 60; days += 1) {
			for (let nr = 0; nr < 2 + (days % 5); nr += 1) {
				view("profile", profile._id, days * 3 + nr, ago(days, nr * 4 + 1));
			}
		}
		db.contentviews.insertMany(views);
		db.userinsightdays.insertMany(Array.from({ length: 60 }, (_, days) => ({
			userId: ada, day: dayOf(ago(days)), postViews: 0, profileViews: 0, viewers: 0, shares: 0,
			likes: (days * 5) % 7, linkClicks: (days * 3) % 4,
			sources: { feed: 1 + (days % 3), links: days % 3, newsletter: days % 7 === 0 ? 2 : 0, other: days % 2, profile: 1, search: days % 4 },
		})));
		db.followdays.insertMany(Array.from({ length: 30 }, (_, days) => ({
			targetKind: "person", targetId: ada, day: dayOf(ago(days + 1)), follows: days % 4, unfollows: days % 9 === 0 ? 1 : 0,
		})));
		const since = dayOf(ago(80));
		db.insightstates.updateOne({ _id: "insights" }, { $set: { countedSince: since, followsSince: since, rolledThrough: null, viewsSince: since } }, { upsert: true });
		JSON.stringify({ post: String(posts[3]._id) });
	`);
}

/** The page scrolls inside a frame, so each lower part gets its own picture. */
async function part(page, title) {
	await page
		.getByRole("heading", { exact: true, name: title })
		.evaluate((node) => node.scrollIntoView({ block: "start" }));
	await page.waitForTimeout(300);
}

export const scenes = [
	{
		as: "ada",
		name: "own-numbers",
		play: async ({ open, page, shot, site, view }) => {
			await open("/insights");
			await page.getByRole("navigation", { name: "Range" }).waitFor();
			await shot("1-overview");
			await part(page, "Profile link clicks");
			await shot("2a-link-clicks");
			await part(page, "Viewers");
			await shot("2b-viewers");
			await part(page, "Followers");
			await shot("2c-followers");
			const ranges = page
				.getByRole("navigation", { name: "Range" })
				.getByRole("link");
			await ranges.last().click();
			await page.waitForTimeout(1500);
			await shot("3-longest-range");
			const [file] = await Promise.all([
				page.waitForEvent("download"),
				page.getByRole("button", { name: "Export CSV" }).click(),
			]);
			console.log(`insights file: ${file.suggestedFilename()}`);
			if (view.width < 500) {
				await page.getByRole("button", { name: "Your posts" }).click();
				await shot("4-your-posts");
			}
			await open(`/insights/posts/${site.insights.post}`);
			await shot("5-one-post");
			await part(page, "Views over time");
			await shot("5a-over-time");
			await part(page, "Views per day");
			await shot("5b-per-day");
		},
	},
	{
		as: "root",
		name: "admin",
		play: async ({ open, page, shot }) => {
			await open("/admin/insights");
			await page.getByLabel("Handle").fill("ada");
			await shot("6-admin-search");
			await page.getByRole("button", { name: "Open" }).click();
			await page.waitForURL((url) => url.href.includes("/admin/insights/ada"));
			await shot("7-admin-ada");
		},
	},
	{
		as: "blank",
		name: "nothing-yet",
		play: async ({ open, shot }) => {
			await open("/insights");
			await shot("8-no-profile");
		},
	},
	{
		as: "bo",
		name: "few-numbers",
		play: async ({ open, shot }) => {
			await open("/insights");
			await shot("9-few-numbers", { fullPage: true });
		},
	},
	{
		as: "bo",
		name: "streak-of-someone",
		play: async ({ open, page, shot }) => {
			await open("/people/ada");
			await page.getByText("-day posting streak").first().waitFor();
			await shot("streak-1-ada");
			await page
				.getByText("-day posting streak")
				.first()
				.scrollIntoViewIfNeeded();
			await shot("streak-2-near");
		},
	},
	{
		as: "cy",
		name: "own-streak",
		play: async ({ open, page, shot }) => {
			await open("/people/cy-new");
			await page.getByText("Post today to keep it.").first().waitFor();
			await page
				.getByText("Post today to keep it.")
				.first()
				.scrollIntoViewIfNeeded();
			await shot("streak-3-own");
		},
	},
];
