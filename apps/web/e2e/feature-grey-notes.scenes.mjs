// The small grey notes (#385): times, counts, hints and placeholders of the
// pages people read most, each against what is behind it, light and dark.

import { checkTexts } from "./page-contrast.mjs";

/** Lists and dates that come after the page itself. */
const SETTLE_MS = 1500;

const main = ({ catalog, news, post }) => ({
	catalog: "/directory?type=tools",
	deals: "/deals",
	events: "/events",
	feed: "/",
	library: "/library",
	news: "/news",
	people: "/people",
	post: `/posts/${post}`,
	publisher: `/publishers/${catalog.entries.brand}`,
	settings: "/settings/organizations",
	stacks: "/stacks",
	story: `/news/${news}`,
	talent: "/talent",
	tool: `/tools/${catalog.entries.tool.slug}`,
});
const own = () => ({
	insights: "/insights",
	invite: "/account/referrals",
	messages: "/messages",
	profile: "/profile",
	search: "/search?q=harbour",
});
const admin = () => ({
	brands: "/admin/brands",
	entries: "/admin/entries",
	newsletter: "/admin/newsletter",
	stats: "/admin/stats",
	users: "/admin/users",
});

/** Reads every page before it says what is wrong with all of them. */
const readAll = (as, pages) => ({
	as,
	name: pages.name,
	play: async ({ open, page, shot, site, view }) => {
		const faults = [];
		for (const [name, address] of Object.entries(pages(site))) {
			await open(address);
			await page.waitForTimeout(SETTLE_MS);
			await shot(name);
			try {
				await checkTexts({
					grey: true,
					name,
					place: page.locator("body"),
					view,
				});
			} catch (error) {
				faults.push(error.message);
			}
		}
		if (faults.length > 0) {
			throw new Error(faults.join("\n"));
		}
	},
});

export const scenes = [
	readAll("ada", main),
	readAll("cy", own),
	readAll("root", admin),
];
