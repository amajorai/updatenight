// The preview tiles of tools (#250): one picture of the maker on each, even
// room around them, and never GitHub's own card with its tiny numbers.

import { LOGOS, LONG_NAME } from "./feature-extra.data.mjs";
import { SHOTS } from "./feature-extra.outside.mjs";
import { mongo } from "./real-site.stack.mjs";

/**
 * Behind the site's service worker, WebKit asks the real network for the
 * made-up pictures, so these scenes go without it.
 */
const NO_WORKER = { serviceWorkers: "block" };

const TILES = [
	[
		"GitHub card only",
		{
			ogImage: "https://opengraph.githubassets.com/1/gil-harbour/tile-github",
			repo: "tile-github",
			stars: 950,
		},
	],
	[
		"Copy of the GitHub card",
		{
			ogImage: `https://${SHOTS}/covers/tool/tile-1-card.png`,
			repo: "tile-copy",
			stars: 112_345,
		},
	],
	[
		"Own picture",
		{ logo: "tool/own.svg", ogImage: `https://${SHOTS}/one.png` },
	],
	[
		"The same picture twice",
		{
			ogImage: `https://${SHOTS}/two.png`,
			screenshots: [`https://${SHOTS}/two.png`],
		},
	],
	[
		"Three pictures",
		{
			ogImage: `https://${SHOTS}/a.png`,
			screenshots: ["a", "b", "c"].map((one) => `https://${SHOTS}/${one}.png`),
		},
	],
	["No picture at all", {}],
	[
		LONG_NAME,
		{
			ogImage:
				"https://opengraph.githubassets.com/1/gil-harbour/a-very-long-repository-name-that-goes-on-and-on",
			repo: "a-very-long-repository-name-that-goes-on-and-on",
			stars: 1_400_000,
		},
	],
	["Picture that is gone", { logo: "missing/tile.svg", repo: "tile-gone" }],
];

export function prepare() {
	const rows = TILES.map(
		([name, { logo, ogImage, repo, screenshots, stars }]) => ({
			name,
			...(logo ? { logo: `https://${LOGOS}/${logo}` } : {}),
			...(ogImage ? { ogImage } : {}),
			...(repo ? { repoUrl: `https://github.com/gil-harbour/${repo}` } : {}),
			...(screenshots ? { screenshots } : {}),
			...(stars ? { github: { stars } } : {}),
		})
	);
	mongo(`
		const now = Date.now();
		db.entries.insertMany(${JSON.stringify(rows)}.map((row, nr) => {
			const at = new Date(now - 5 * 3600000 - nr * 60000);
			return {
				kind: "tool", slug: "tile-" + nr, tagline: "Reads long logs and says what went wrong, one line at a time",
				description: "A made-up entry of the test site.", homepageUrl: "https://example.com/tile-" + nr,
				categories: ["Developer Tools"], tags: ["tiles"], pricing: "free", body: { overview: "It reads the logs." },
				status: "published", source: { kind: "manual" }, viewCount: 0,
				publishedAt: at, sharedAt: at, createdAt: at, updatedAt: at, ...row,
			};
		}));
	`);
}

/** Runs in the page: each card in the list, its place and its pictures. */
function readCards() {
	const cards = new Map();
	for (const link of document.querySelectorAll('main a[href^="/tools/"]')) {
		const card = link.closest("article, li, .group\\/card") ?? link;
		cards.set(link.getAttribute("href"), card);
	}
	return [...cards].map(([href, card]) => {
		const box = card.getBoundingClientRect();
		const sources = [...card.querySelectorAll("img")]
			.filter((image) => !image.className.includes("blur"))
			.map((image) => image.currentSrc || image.src);
		return {
			height: Math.round(box.height),
			href,
			left: Math.round(box.left),
			sources,
			top: Math.round(box.top + window.scrollY),
			width: Math.round(box.width),
		};
	});
}

/** The same picture twice in one card, or cards of a row with other widths. */
function unevenIn(cards) {
	const wrong = [];
	for (const { href, sources } of cards) {
		if (new Set(sources).size !== sources.length) {
			wrong.push(`${href} shows a picture twice: ${sources.join(" ")}`);
		}
		if (sources.some((src) => src.includes("opengraph.githubassets"))) {
			wrong.push(`${href} shows GitHub's own card`);
		}
	}
	const widths = new Set(cards.map((card) => card.width));
	if (widths.size > 1) {
		wrong.push(`widths ${[...widths].join(", ")}`);
	}
	return wrong;
}

/** Runs in the page: the names on tiles that are cut off at the side. */
function cutNames() {
	return [...document.querySelectorAll("main .bg-frame > .line-clamp-2")]
		.filter((name) => name.scrollWidth > name.clientWidth + 1)
		.map((name) => `the tile of "${name.textContent}" cuts its name off`);
}

export const scenes = [
	{
		context: NO_WORKER,
		name: "tiles",
		play: async ({ open, page, shot, view }) => {
			await open("/directory?type=tools&sort=newest");
			await page.getByText("GitHub card only").first().waitFor();
			await page.waitForTimeout(1000);
			await shot("1-directory", { fullPage: true });
			const cards = await page.evaluate(readCards);
			const lefts = [...new Set(cards.map((card) => card.left))].sort(
				(one, other) => one - other
			);
			console.log(
				`tiles ${view.name}: ${cards.length} cards, columns at ${lefts.join(", ")}, widths ${[...new Set(cards.map((card) => card.width))].join(", ")}`
			);
			const wrong = [...unevenIn(cards), ...(await page.evaluate(cutNames))];
			await open("/directory");
			await shot("2-directory-start", { fullPage: true });
			wrong.push(...(await page.evaluate(cutNames)));
			await open("/");
			const row = page.getByText("GitHub card only").first();
			await row.scrollIntoViewIfNeeded().catch(() => null);
			await shot("3-feed", { fullPage: true });
			for (const nr of [0, 1, 3, 4, 5, 6]) {
				await open(`/tools/tile-${nr}`);
				await shot(`4-page-${nr}`);
			}
			if (wrong.length > 0) {
				throw new Error(wrong.join("\n"));
			}
		},
	},
];
