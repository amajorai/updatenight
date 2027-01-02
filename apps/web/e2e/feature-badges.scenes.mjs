// The badges of type, category, tag and status (#719), on a computer, a
// tablet and a phone, in light and in dark: each stands on one line, whole and
// inside the screen, and a type keeps its icon and its word on every page.

import assert from "node:assert/strict";

const TABLET = { height: 1180, width: 820 };
/** The tallest badge, one on a page, and a little for the rounding. */
const ONE_LINE = 30;
const BADGES = "main [data-slot=badge]";

/** In the page: what is wrong with the badges a person sees. */
function faults(badges, oneLine) {
	const slides = (badge) => {
		let box = badge.parentElement;
		while (box) {
			if (["auto", "scroll"].includes(getComputedStyle(box).overflowX)) {
				return true;
			}
			box = box.parentElement;
		}
		return false;
	};
	const wide = document.documentElement.clientWidth;
	const seen = badges.filter((badge) => badge.checkVisibility());
	const wrong = [];
	for (const badge of seen) {
		const box = badge.getBoundingClientRect();
		const words = badge.textContent.trim();
		if (box.height > oneLine) {
			wrong.push(`"${words}" is ${Math.round(box.height)} px high`);
		}
		// One in a row that a person slides is out of the screen on purpose.
		if (!slides(badge) && (box.left < -1 || box.right > wide + 1)) {
			wrong.push(`"${words}" leaves the screen`);
		}
		if (badge.dataset.type && !badge.querySelector("svg")) {
			wrong.push(`"${words}" has no icon`);
		}
	}
	return { seen: seen.length, wrong };
}

/** Opens each page, takes its picture, and says at the end what is wrong. */
async function tour({ open, page, shot, view }, pages) {
	const wrong = [];
	for (const [name, address, least = 1] of pages) {
		const check = async (size) => {
			if (least > 0) {
				// Rows can come after the head of the page.
				await page
					.locator(BADGES)
					.filter({ visible: true })
					.first()
					.waitFor({ timeout: 10_000 })
					.catch(() => undefined);
			}
			const found = await page.locator(BADGES).evaluateAll(faults, ONE_LINE);
			wrong.push(...found.wrong.map((words) => `${name} ${size}: ${words}`));
			if (found.seen < least) {
				wrong.push(`${name} ${size}: ${found.seen} of ${least} badges`);
			}
		};
		// The cards below the head of the page.
		const down = async (picture) => {
			if (name === "feed") {
				// The rows of news and tools are below the posts.
				await page
					.getByText("Made-up story 2")
					.first()
					.evaluate((row) => row.scrollIntoView({ block: "center" }));
			} else {
				await page.evaluate(() => window.scrollTo(0, 620));
			}
			await shot(`${picture}-down`);
			await page.evaluate(() => window.scrollTo(0, 0));
		};
		await open(address);
		await shot(name);
		await check(view.width);
		await down(name);
		if (view.width > TABLET.width) {
			await page.setViewportSize(TABLET);
			await shot(`${name}-tablet`);
			await check("tablet");
			await down(`${name}-tablet`);
			await page.setViewportSize({ height: view.height, width: view.width });
		}
	}
	assert.deepEqual(wrong, []);
}

export const scenes = [
	{
		as: "ada",
		name: "badges on the public pages",
		play: (scene) => {
			const { entries } = scene.site.catalog;
			return tour(scene, [
				["feed", "/"],
				["news", "/news"],
				["directory", "/directory"],
				["tool", `/tools/${entries.tool.slug}`],
				["search", "/search?q=harbour", 0],
				["people", "/people/ada", 0],
				["talent", "/talent", 0],
				["projects", "/projects"],
				["events", "/events", 0],
				["jobs", "/jobs", 0],
			]);
		},
	},
	{
		as: "root",
		name: "badges in the admin",
		play: (scene) =>
			tour(scene, [
				["admin-entries", "/admin/entries", 0],
				["admin-deals", "/admin/deals"],
				["admin-events", "/admin/events"],
				["admin-campaigns", "/admin/campaigns"],
				["admin-reports", "/admin/reports", 0],
			]),
	},
];
