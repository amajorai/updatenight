// Nothing that floats lies on words (#381): the reply bar on the "Replies"
// heading, the admin's top fade on a title, the Ask button on the last lines.

import { mongoJson } from "./real-site.stack.mjs";

const STEP = 24;
const SETTLE_MS = 400;
const SCROLLS = 20;
const isWide = (page) => page.viewportSize().width >= 1024;

export function prepare() {
	const found = mongoJson(
		"JSON.stringify(db.entries.findOne({ status: 'published', componentLibrarySlug: { $exists: true, $ne: null } }, { slug: 1, componentLibrarySlug: 1, componentSlug: 1 }))"
	);
	const library = `/libraries/${found.componentLibrarySlug}`;
	return {
		component: `${library}/${found.componentSlug ?? found.slug}`,
		library,
	};
}

/** Every page of the site with an end to scroll to, one of each kind. */
const pagesOf = (site) => ({
	article: `/articles/${site.article}`,
	component: site.overlaps.component,
	event: `/events/${site.catalog.event}`,
	home: "/",
	job: `/jobs/${site.job}`,
	jobs: "/jobs",
	launches: "/launches",
	leaderboard: "/leaderboard",
	library: site.overlaps.library,
	messages: "/messages",
	news: `/news/${site.news}`,
	newslist: "/news",
	person: "/people/ada",
	post: `/posts/${site.post}`,
	pricing: "/pricing",
	project: `/projects/${site.project}`,
	settings: "/settings",
	tool: `/tools/${site.catalog.entries.tool.slug}`,
});

/** In the page: the words that lie under the Ask button. */
function wordsUnderAsk() {
	const ask = document.querySelector(".un-agent-launcher");
	if (!ask) {
		return [];
	}
	const box = ask.getBoundingClientRect();
	const words = [];
	const walker = document.createTreeWalker(
		document.querySelector("main"),
		NodeFilter.SHOW_TEXT
	);
	while (walker.nextNode()) {
		const node = walker.currentNode;
		const parent = node.parentElement;
		// Words only for a screen reader lie nowhere that can be seen.
		if (
			!(node.data.trim() && parent.checkVisibility()) ||
			parent.closest(".sr-only")
		) {
			continue;
		}
		const range = document.createRange();
		range.selectNodeContents(node);
		for (const line of range.getClientRects()) {
			if (
				line.width > 1 &&
				line.right > box.left &&
				line.left < box.right &&
				line.bottom > box.top + 2 &&
				line.top < box.bottom - 2
			) {
				words.push(node.data.trim().slice(0, 60));
				break;
			}
		}
	}
	return words;
}

/** Goes to the end, again while something that loads late moves it down. */
async function toEnd(page) {
	let end = -1;
	for (let tries = 0; tries < SCROLLS; tries++) {
		const now = await page.evaluate(() => {
			const main = document.querySelector("main");
			main.scrollTop = main.scrollHeight;
			return main.scrollHeight;
		});
		await page.waitForTimeout(SETTLE_MS);
		if (now === end) {
			return;
		}
		end = now;
	}
}

/** In the page: how many pixels the reply bar takes of the Replies heading. */
async function barOnHeading(step) {
	const main = document.querySelector("main");
	const heading = document.querySelector("#replies-title");
	const bar = document.querySelector("#reply");
	const frame = () => new Promise((done) => requestAnimationFrame(done));
	let most = 0;
	// From the heading just below the screen until it is high on the page.
	const start = heading.getBoundingClientRect().top + main.scrollTop;
	const first = Math.max(0, start - window.innerHeight);
	for (let at = first; at < start - 100; at += step) {
		main.scrollTop = at;
		await frame();
		const words = heading.getBoundingClientRect();
		const over = bar.getBoundingClientRect();
		most = Math.max(
			most,
			Math.min(words.bottom, over.bottom) - Math.max(words.top, over.top)
		);
	}
	main.scrollTop = start - window.innerHeight * 0.8;
	return Math.round(most);
}

/** In the page: what the admin's top fade reaches of the first words. */
function fadeOnWords() {
	const fade = document.querySelector(".un-header-blur");
	const end = fade.getBoundingClientRect().bottom;
	return [...document.querySelectorAll('main h1, nav[aria-label="Admin"] a')]
		.filter((part) => part.checkVisibility())
		.map((part) => [part.textContent, part.getBoundingClientRect().top - end])
		.filter(([, room]) => room < 0)
		.map(([text, room]) => `${text} (${Math.round(room)} px)`);
}

function tell(faults) {
	if (faults.length > 0) {
		throw new Error(faults.join("\n"));
	}
}

export const scenes = [
	{
		as: "bo",
		name: "replies-heading",
		play: async ({ open, page, shot, site }) => {
			const faults = [];
			for (const kind of ["component", "library", "tool", "news"]) {
				const address = pagesOf(site)[kind];
				await open(address);
				await page.locator("#replies-title").waitFor();
				await page.locator("#reply").waitFor();
				await page.waitForTimeout(SETTLE_MS);
				await shot(`open-${kind}`);
				const covered = await page.evaluate(barOnHeading, STEP);
				if (covered > 0) {
					faults.push(`${address}: the bar covers ${covered} px of Replies`);
				}
				await page.waitForTimeout(SETTLE_MS);
				await shot(`heading-${kind}`);
			}
			tell(faults);
		},
	},
	{
		as: "bo",
		name: "page-ends",
		play: async ({ open, page, shot, site }) => {
			const faults = [];
			for (const [kind, address] of Object.entries(pagesOf(site))) {
				await open(address);
				await page.waitForTimeout(SETTLE_MS);
				await toEnd(page);
				// Beside the page of a wide screen the button has room of its own.
				const words = isWide(page) ? [] : await page.evaluate(wordsUnderAsk);
				if (words.length > 0) {
					faults.push(`${address}: under the Ask button: ${words.join(" | ")}`);
				}
				await shot(`end-${kind}`);
			}
			tell(faults);
		},
	},
	{
		as: "root",
		name: "admin-top",
		play: async ({ open, page, shot }) => {
			const faults = [];
			for (const [name, address] of [
				["overview", "/admin"],
				["scrape", "/admin/scrape"],
				["reports", "/admin/reports"],
			]) {
				await open(address);
				await page.locator("main h1").first().waitFor();
				await page.waitForTimeout(SETTLE_MS);
				for (const part of await page.evaluate(fadeOnWords)) {
					faults.push(`${address}: the fade lies on ${part}`);
				}
				await shot(name);
			}
			tell(faults);
		},
	},
];
