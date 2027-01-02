// How the important pages look before a release (#271): each from its top to
// its end, for a visitor and for a member, and a picture of the shared parts
// that only a press opens. No text is in a monospace face, and the address in
// the share sheet of a phone is as high as its button.

import assert from "node:assert/strict";

const PHONE = 640;

const visitorPages = ({ article, catalog, news }) => ({
	article: `/articles/${article}`,
	deals: "/deals",
	directory: "/directory",
	home: "/",
	launches: "/launches",
	login: "/login",
	newsletter: "/newsletter",
	people: "/people",
	pricing: "/pricing",
	"search-empty": "/search",
	"search-nothing": "/search?q=zzzzqqq",
	"search-results": "/search?q=harbour",
	skill: `/skills/${catalog.entries.skill.slug}`,
	story: `/news/${news}`,
	tool: `/tools/${catalog.entries.tool.slug}`,
});

const memberPages = ({ catalog, post, project }) => ({
	account: "/account",
	articles: "/articles",
	event: `/events/${catalog.event}`,
	home: "/",
	insights: "/insights",
	leaderboard: "/leaderboard",
	library: "/library",
	map: "/map",
	person: "/people/ada",
	post: `/posts/${post}`,
	project: `/projects/${project}`,
	projects: "/projects",
	stack: `/stacks/${catalog.stack}`,
	stacks: "/stacks",
});

/** In the page: the words that are drawn in a monospace face. */
function monospaceWords() {
	const words = new Set();
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) {
		const { data, parentElement } = walker.currentNode;
		if (
			data.trim() &&
			parentElement.checkVisibility() &&
			/mono/i.test(getComputedStyle(parentElement).fontFamily)
		) {
			words.add(data.trim().slice(0, 40));
		}
	}
	return [...words];
}

const lookAt =
	(pagesOf) =>
	async ({ open, page, shot, site }) => {
		const faults = [];
		for (const [name, address] of Object.entries(pagesOf(site))) {
			await open(address);
			await shot(name, { fullPage: true });
			for (const words of await page.evaluate(monospaceWords)) {
				faults.push(`${address}: "${words}" is in a monospace face`);
			}
		}
		assert.deepEqual(faults, []);
	};

export const scenes = [
	{ name: "visitor", play: lookAt(visitorPages) },
	{ as: "ada", name: "member", play: lookAt(memberPages) },
	{
		as: "ada",
		name: "share-address",
		play: async ({ open, page, shot, site, view }) => {
			await open(`/projects/${site.project}`);
			await page
				.locator("summary", { hasText: "Share" })
				.filter({ visible: true })
				.click();
			const copy = page.getByRole("button", { name: "Copy link" });
			await copy.waitFor();
			await shot("share");
			const [button, row] = await copy.evaluate((node) =>
				[node, node.parentElement].map((one) => one.getBoundingClientRect())
			);
			assert.ok(row.height >= button.height, "the address row is squashed");
			if (view.width < PHONE) {
				assert.ok(button.height >= 44, "Copy is too low for a finger");
			}
		},
	},
];
