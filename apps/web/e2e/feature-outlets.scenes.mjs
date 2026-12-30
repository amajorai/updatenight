// News outlets with a profile of their own (#142), the place a reader had in
// the list, and the pictures of news sources in the dark (#237).

import { addOutlets } from "./feature-extra.data.mjs";
import { mongoJson } from "./real-site.stack.mjs";

const LIST = "/publishers?kind=outlets";

/**
 * Behind the site's service worker, WebKit asks the real network for the
 * made-up pictures, so these scenes go without it.
 */
const NO_WORKER = { serviceWorkers: "block" };

let storyPage;

export function prepare() {
	addOutlets();
	const id = mongoJson(
		'JSON.stringify(String(db.news.findOne({ sourceName: "Black Mark Daily" })._id))'
	);
	storyPage = `/news/${id}`;
}

/** Which outlets are in view, and how far the list is scrolled down. */
const placeOf = (page) =>
	page.evaluate(() => {
		const inView = [...document.querySelectorAll("main a[href]")].filter(
			(link) => {
				const box = link.getBoundingClientRect();
				return (
					link.pathname.startsWith("/publishers/outlet-") &&
					!link.closest("[inert]") &&
					box.width > 0 &&
					box.left >= -20 &&
					box.right <= window.innerWidth + 20 &&
					box.top >= 0 &&
					box.top < window.innerHeight
				);
			}
		);
		return {
			names: [...new Set(inView.map((link) => link.pathname.split("-")[1]))],
			top: Math.round(document.querySelector("main").scrollTop),
		};
	});

/** Runs in every page: what the list saves and what scrolls, one per line. */
function traceList() {
	const log = (words) => {
		window.listTrace = window.listTrace ?? [];
		if (window.listTrace.length < 60) {
			window.listTrace.push(`${Math.round(performance.now())} ${words}`);
		}
	};
	const keep = Storage.prototype.setItem;
	Storage.prototype.setItem = function setItem(key, value) {
		if (String(key).startsWith("un:")) {
			log(`${key.slice(3)} = ${value}`);
		}
		return keep.call(this, key, value);
	};
	window.addEventListener("popstate", () => log(`popstate ${location.search}`));
	window.navigation?.addEventListener("currententrychange", (event) =>
		log(`entry ${event.navigationType} ${location.search}`)
	);
	let last = "";
	document.addEventListener(
		"scroll",
		({ target }) => {
			const box = target.scrollingElement ?? target;
			const words = `${box.tagName}.${String(box.className).slice(0, 30)}`;
			if (words !== last) {
				log(`scroll ${words} at ${Math.round(box.scrollTop)}`);
			}
			last = words;
		},
		true
	);
}

/** The boxes around the list that count as scrolling ones. */
const boxesOf = (page) =>
	page.evaluate(() => {
		const found = [];
		let box = document.querySelector("main h1");
		for (box = box?.parentElement; box; box = box.parentElement) {
			const { overflowY } = getComputedStyle(box);
			if (overflowY !== "visible") {
				found.push(
					`${box.tagName}.${String(box.className).slice(0, 40)} ${overflowY} ${box.scrollHeight}/${box.clientHeight}`
				);
			}
		}
		return found.join(" | ");
	});

/** Goes on with the wheel, or a swipe on the row, until `target` shows. */
async function goTo(page, target, sideways) {
	for (let turn = 0; turn < 60; turn += 1) {
		const box = await target.boundingBox();
		const { height, width } = page.viewportSize();
		if (
			box &&
			box.x >= 0 &&
			box.x + box.width <= width + 20 &&
			box.y > 100 &&
			box.y + box.height < height - 90
		) {
			return;
		}
		if (sideways) {
			await page.evaluate(() => {
				const row = document.querySelector("main .overflow-x-auto.flex");
				row.scrollLeft += 300;
			});
		} else {
			await page.mouse.wheel(0, 200);
		}
		await page.waitForTimeout(60);
	}
	throw new Error("the list never came to the outlet");
}

export const scenes = [
	{
		name: "place-in-list",
		play: async ({ context, open, page, shot, view }) => {
			await context.addInitScript(traceList);
			// The first view is one sideways row; a computer also has a grid.
			const looks = view.width > 600 ? ["row", "grid"] : ["row"];
			const lost = [];
			for (const look of looks) {
				await open("/pricing");
				await open(LIST);
				await page.getByText("Black Mark Daily").first().waitFor();
				await shot(`1-outlets-${look}`);
				if (look === "grid") {
					await page.getByRole("button", { exact: true, name: "Grid" }).click();
					await page.mouse.move(700, 500);
					await shot("2-grid");
				}
				const target = page
					.getByRole("link")
					.and(page.locator('main a[href="/publishers/outlet-27"]'))
					.first();
				await goTo(page, target, look === "row");
				await page.waitForTimeout(700);
				const places = [await placeOf(page)];
				const boxes = await boxesOf(page);
				await shot(`3-far-down-${look}`);
				const open27 = () =>
					page.waitForURL((url) => url.pathname.endsWith("/outlet-27"));
				const backToList = async () => {
					await page.goBack();
					await page.waitForURL((url) => url.search.includes("kind=outlets"));
					await page.waitForTimeout(1800);
					places.push(await placeOf(page));
				};
				await target.click();
				await open27();
				await shot(`4-outlet-${look}`);
				await backToList();
				await shot(`5-back-${look}`);
				await page.goForward();
				await open27();
				await page.waitForTimeout(1200);
				await backToList();
				const trace = await page.evaluate(() => window.listTrace);
				await page.reload();
				await page.waitForTimeout(1800);
				places.push(await placeOf(page));
				const words = places
					.map(({ names, top }) => `${top} (${names})`)
					.join(", then ");
				console.log(`list place ${view.name} ${look}: ${words}`);
				const [first, ...later] = places;
				if (!first.names.includes("27")) {
					throw new Error(`${look}: outlet 27 is not in view: ${words}`);
				}
				if (
					later.some(
						({ names, top }) =>
							!names.includes("27") || Math.abs(top - first.top) > 60
					)
				) {
					console.log(`list boxes ${view.name} ${look}: ${boxes}`);
					console.log(`list trace ${view.name} ${look}: ${trace.join(" ; ")}`);
					lost.push(`the ${look} lost its place: ${words}`);
				}
			}
			if (lost.length > 0) {
				throw new Error(lost.join("\n"));
			}
		},
	},
	{
		as: "bo",
		context: NO_WORKER,
		name: "profile",
		play: async ({ open, page, shot }) => {
			await open("/publishers/outlet-0");
			await page.getByRole("heading", { level: 1 }).waitFor();
			await shot("6-profile", { fullPage: true });
			const follow = page.getByRole("button", { name: "Follow" }).first();
			await follow.click();
			await page.getByRole("button", { name: "Following" }).first().waitFor();
			await shot("7-following");
			await page.getByRole("button", { name: "Following" }).first().click();
			await page.waitForTimeout(700);
			await shot("8-unfollow");
			await open("/publishers/outlet-0?page=9");
			await page.getByText("No stories on this page").waitFor();
			await shot("9-past-the-end");
			await page.getByRole("link", { name: "Newest stories" }).click();
			await page.getByText("Story 1 of Black Mark Daily").first().waitFor();
			for (const nr of [2, 3, 4]) {
				await open(`/publishers/outlet-${nr}`);
				await shot(`10-outlet-${nr}`);
			}
		},
	},
	{
		context: NO_WORKER,
		name: "source-pictures",
		play: async ({ open, page, shot }) => {
			await open("/news?q=night+shift");
			await page.waitForTimeout(700);
			await shot("11-news", { fullPage: true });
			const tiles = await page.evaluate(() =>
				[...document.querySelectorAll('main img[src*="logos.example"]')].map(
					(image) => getComputedStyle(image).backgroundColor
				)
			);
			console.log(`source tiles: ${tiles.length} ${[...new Set(tiles)]}`);
			// The title in the list opens the source itself, in a new tab.
			await open(storyPage);
			await page.getByRole("heading", { level: 1 }).waitFor();
			await shot("12-story");
			await page.locator('main a[href="/publishers/outlet-0"]').first().click();
			await page.waitForURL((url) => url.pathname === "/publishers/outlet-0");
		},
	},
];
