// The right panel of a page (#244): beside the page on a wide screen, in a
// drawer behind a button on a phone.

import { mongoJson } from "./real-site.stack.mjs";

const onPhone = (page) => page.viewportSize().width < 500;
const buttonOf = (page) =>
	page.getByRole("button", { name: "Open side panel" });
const drawerOf = (page) => page.getByRole("dialog", { name: "Side panel" });

function must(condition, words) {
	if (!condition) {
		throw new Error(words);
	}
}

/** Their panel holds only the search box, which phones have in the tab bar. */
const SEARCH_ONLY = ["article", "news", "post", "stack"];

/** A page of every kind that has a panel. */
const pagesOf = (site) => ({
	article: `/articles/${site.article}`,
	component: site["phone-panel"].component,
	event: `/events/${site.catalog.event}`,
	events: "/events",
	home: "/",
	job: `/jobs/${site.job}`,
	jobs: "/jobs",
	launches: "/launches",
	leaderboard: "/leaderboard",
	news: `/news/${site.news}`,
	person: "/people/ada",
	post: `/posts/${site.post}`,
	project: `/projects/${site.project}`,
	projects: "/projects",
	stack: `/stacks/${site.catalog.stack}`,
	stacks: "/stacks",
	talent: "/talent",
	tool: `/tools/${site.catalog.entries.tool.slug}`,
});

export function prepare() {
	const found = mongoJson(
		"JSON.stringify(db.entries.findOne({ status: 'published', componentLibrarySlug: { $exists: true, $ne: null } }, { slug: 1, componentLibrarySlug: 1, componentSlug: 1 }))"
	);
	return {
		component: `/libraries/${found.componentLibrarySlug}/${found.componentSlug ?? found.slug}`,
	};
}

export const scenes = [
	{
		as: "bo",
		name: "every-page",
		play: async ({ open, page, shot, site }) => {
			for (const [name, address] of Object.entries(pagesOf(site))) {
				await open(address);
				if (!onPhone(page)) {
					must(
						!(await buttonOf(page)
							.isVisible()
							.catch(() => false)),
						`${address}: the phone's button shows on a wide screen`
					);
					await shot(name);
					continue;
				}
				if (SEARCH_ONLY.includes(name)) {
					must(
						(await buttonOf(page).count()) === 0,
						`${address}: a panel button and nothing to show`
					);
					continue;
				}
				await buttonOf(page).tap();
				await drawerOf(page).waitFor();
				await shot(name);
				// Back closes it and stays on the page.
				await page.goBack();
				await drawerOf(page).waitFor({ state: "hidden" });
				must(
					new URL(page.url()).pathname === address,
					`${address}: Back leaves the page`
				);
			}
		},
	},
	{
		as: "bo",
		name: "link",
		play: async ({ open, page, shot, site }) => {
			if (!onPhone(page)) {
				return;
			}
			const address = `/projects/${site.project}`;
			await open(address);
			await shot("link-1-button");
			await buttonOf(page).tap();
			const link = drawerOf(page).locator('a[href^="/"]').first();
			const to = await link.getAttribute("href");
			await link.tap();
			await page.waitForURL(`**${to}`);
			await drawerOf(page).waitFor({ state: "hidden" });
			await shot("link-2-arrived");
			await page.goBack();
			await page.waitForURL(`**${address}`);
			must(
				!(await drawerOf(page).isVisible()),
				"the drawer opens again after Back"
			);
		},
	},
];
