// Tabs that slide on a phone (#702): what a tab shows and the mark on the
// tab follow the finger, letting go finishes the slide or brings it back, and
// a tap slides the same way. Every page with tabs is tried. A wide screen and
// a phone that asks for less movement change at once, as before.

import { hasFinger, must, onPhone } from "./phone-drawers.steps.mjs";
import {
	freeSpot,
	mustFollow,
	mustKeepRow,
	mustSlide,
	putFinger,
	tabsOf,
} from "./sliding-tabs.steps.mjs";

/** The other scenes ask for less movement, so their pictures stand still. */
const MOVES = { reducedMotion: "no-preference" };
const MIDDLE = 195;
const WIDTH = 390;

/** Three people answer, so that the replies have an order to choose. */
export async function prepare({ people, post }) {
	for (const [name, body] of [
		["ada", "It reads the whole log first."],
		["cy", "Does it also read old logs?"],
		["bo", "It found my bug in a minute."],
	]) {
		await people[name].call("POST", "/community/feed", {
			body,
			replyToId: post,
			tags: ["agents"],
			type: "discussion",
		});
	}
}

const PAGES = [
	{ name: "feed", path: () => "/" },
	{ name: "messages", path: () => "/messages" },
	{ name: "stacks", path: () => "/stacks" },
	{ name: "directory", path: () => "/directory?type=tools" },
	{ name: "publishers", path: () => "/publishers" },
	{ name: "person", path: () => "/people/ada" },
	{ name: "follows", path: () => "/people/ada/followers" },
	{ name: "replies", path: (site) => `/posts/${site.post}` },
];

/** From where to where a finger pulls to turn to the tab on a side. */
const startOf = (side) => (side > 0 ? 330 : 60);

/** Safari draws few frames on a test machine, or none: there it has to begin. */
async function mustSlideHere({ frames, page, side, tabs, words }) {
	must(await tabs.slid(), `${words}: no slide began`);
	mustSlide(frames, side, words, hasFinger(page) ? 3 : 0);
}

/** A tap there, a slow pull back that is let go too early, and one that is not. */
async function tryTabs({ area, name, page, shot }) {
	const tabs = await tabsOf(page, area);
	const first = await tabs.look();
	const from = first.active;
	const side = from + 1 < first.tabs.length ? 1 : -1;
	const to = from + side;

	await tabs.tab(to).scrollIntoViewIfNeeded();
	const taps = await tabs.framesOf(
		() => tabs.tab(to).tap(),
		to,
		`${name}, after a tap`
	);
	await mustSlideHere({
		frames: taps,
		page,
		side,
		tabs,
		words: `${name}, a tap`,
	});
	mustKeepRow(taps, `${name}, a tap`);
	if (!hasFinger(page)) {
		return;
	}
	await page.waitForTimeout(600);
	const y = await freeSpot(page, area);
	must(y !== null, `${name}: no place for a finger`);

	const early = await putFinger(page, { x: startOf(-side), y });
	await early.moveTo({ x: startOf(-side) + side * 150, y: y + 4 });
	await shot(`${name}-held`);
	mustFollow(
		await tabs.look(),
		{ from: to, moved: side * 150, to: from },
		`${name}, a slow pull`
	);
	await early.letGo();
	await tabs.settled(to, `${name}, let go too early`);

	const far = await putFinger(page, { x: startOf(-side), y });
	await far.moveTo({ x: startOf(-side) + side * 260, y: y + 4 });
	const pulls = await tabs.framesOf(
		far.letGo,
		from,
		`${name}, pulled past the middle`
	);
	mustKeepRow(pulls, `${name}, pulled past the middle`);
	await shot(`${name}-after`);
}

export const scenes = [
	...PAGES.map(({ name, path }) => ({
		as: "bo",
		context: MOVES,
		name,
		play: async ({ open, page, quiet, shot, site }) => {
			if (!onPhone(page)) {
				return;
			}
			await open(path(site));
			await quiet();
			await tryTabs({ name, page, shot });
		},
	})),
	{
		as: "ada",
		context: MOVES,
		name: "settings",
		play: async ({ open, page, quiet, shot }) => {
			if (!onPhone(page)) {
				return;
			}
			await open("/org/lantern-works");
			await quiet();
			await tryTabs({ name: "settings", page, shot });
		},
	},
	{
		as: "bo",
		context: MOVES,
		name: "agent",
		play: async ({ open, page, shot }) => {
			if (!onPhone(page)) {
				return;
			}
			await open("/tools");
			await page
				.getByRole("button", { exact: true, name: "Ask Update Night" })
				.tap();
			await page.waitForTimeout(900);
			await tryTabs({
				area: "[data-swipe-tabs]:not(main *)",
				name: "agent",
				page,
				shot,
			});
		},
	},
	{
		as: "bo",
		context: MOVES,
		name: "far",
		// A tap across tabs of different widths in a row that scrolls sideways.
		play: async ({ open, page, shot }) => {
			if (!onPhone(page)) {
				return;
			}
			await open("/directory?type=tools");
			const tabs = await tabsOf(page);
			for (const [from, to] of [
				[1, 3],
				[3, 5],
				[5, 2],
			]) {
				const words = `from type ${from} to type ${to}`;
				await tabs.tab(to).scrollIntoViewIfNeeded();
				const frames = await tabs.framesOf(() => tabs.tab(to).tap(), to, words);
				const side = Math.sign(to - from);
				await mustSlideHere({ frames, page, side, tabs, words });
				const { mark } = await tabs.look();
				must(
					mark.left >= 0 && mark.left + mark.width <= WIDTH,
					`${words}: the chosen tab is out of view, ${JSON.stringify(mark)}`
				);
				await shot(`far-${to}`);
			}
		},
	},
	{
		as: "bo",
		context: MOVES,
		name: "flick",
		play: async ({ open, page, shot }) => {
			if (!(onPhone(page) && hasFinger(page))) {
				return;
			}
			await open("/messages");
			const tabs = await tabsOf(page);
			const y = await freeSpot(page);
			const flick = async (x, moved, index, words) => {
				const act = async () => {
					const finger = await putFinger(page, { x, y });
					await finger.moveTo({ x: x + moved, y: y + 2 }, 4);
					await finger.letGo(8);
				};
				const frames = await tabs.framesOf(act, index, words);
				mustSlide(frames, -Math.sign(moved), words);
			};
			await flick(300, -90, 1, "a flick to the next tab");
			await flick(90, 90, 0, "a flick back");

			// Nothing comes before the first tab and after the last one.
			for (const [x, moved, index] of [
				[90, 200, 0],
				[300, -200, 1],
			]) {
				if (index === 1) {
					await tabs.tab(1).tap();
				}
				await tabs.settled(index, `tab ${index}`);
				await page.waitForTimeout(500);
				const finger = await putFinger(page, { x, y });
				await finger.moveTo({ x: x + moved, y });
				const { beside, x: gives } = await tabs.look();
				const part = gives / moved;
				must(
					beside === null && part > 0.1 && part < 0.4,
					`the end at tab ${index} gives ${gives} px`
				);
				await shot(`end-${index}`);
				await finger.letGo();
				await tabs.settled(index, `the end at tab ${index}`);
			}
		},
	},
	{
		as: "bo",
		context: MOVES,
		name: "scrolled",
		play: async ({ open, page, shot }) => {
			if (!(onPhone(page) && hasFinger(page))) {
				return;
			}
			for (const [name, path] of [
				["feed", "/"],
				["directory", "/directory?type=tools"],
			]) {
				await open(path);
				const tabs = await tabsOf(page);
				const { active } = await tabs.look();
				const down = await page.evaluate(() => {
					const main = document.querySelector("main");
					main.scrollTop = 700;
					return main.scrollTop;
				});
				must(down > 300, `${name}: too short to scroll, ${down}`);
				await page.waitForTimeout(700);
				const y = await freeSpot(page);
				const finger = await putFinger(page, { x: 330, y });
				await finger.moveTo({ x: 200, y });
				await shot(`scrolled-${name}-held`);
				await finger.moveTo({ x: 40, y });
				await finger.letGo();
				const { rowTop } = await tabs.settled(active + 1, `${name}, scrolled`);
				must(
					rowTop >= 0 && rowTop < 200,
					`${name}: the tabs are at ${rowTop} after a turn from far down`
				);
				await shot(`scrolled-${name}-after`);
			}
		},
	},
	{
		as: "bo",
		context: MOVES,
		name: "others",
		// What a finger did before still works beside it.
		play: async ({ open, page }) => {
			if (!(onPhone(page) && hasFinger(page))) {
				return;
			}
			await open("/");
			const tabs = await tabsOf(page);
			const { active } = await tabs.look();
			const top = () =>
				page.evaluate(() => document.querySelector("main").scrollTop);
			const y = await freeSpot(page);
			const scroll = await putFinger(page, { x: MIDDLE, y: 700 });
			await scroll.moveTo({ x: MIDDLE - 30, y: 300 });
			must((await tabs.look()).x === 0, "a scroll moved the tabs");
			await scroll.letGo();
			await page.waitForTimeout(900);
			must((await top()) > 100, "the page does not scroll");

			await open("/");
			const again = await tabsOf(page);
			const edge = await putFinger(page, { x: 8, y });
			await edge.moveTo({ x: 260, y });
			must((await again.look()).x === 0, "the edge belongs to the phone");
			await edge.letGo();
			await again.settled(active, "a pull from the edge");

			// A row that scrolls sideways moves itself.
			await open("/directory?type=tools");
			const types = await tabsOf(page);
			const { rowTop } = await types.look();
			const row = await putFinger(page, { x: 330, y: rowTop + 15 });
			await row.moveTo({ x: 90, y: rowTop + 15 });
			await row.letGo();
			await page.waitForTimeout(700);
			const now = await types.settled(1, "a pull on the row itself");
			must(now.tabs[0].left < 0, "the row of types does not scroll");
		},
	},
	{
		as: "bo",
		name: "still",
		// Less movement, as a phone can ask for: the tab changes at once.
		play: async ({ open, page }) => {
			if (!onPhone(page)) {
				return;
			}
			await open("/messages");
			const tabs = await tabsOf(page);
			const act = async () => {
				if (!hasFinger(page)) {
					await tabs.tab(1).tap();
					return;
				}
				const finger = await putFinger(page, { x: 330, y: 500 });
				await finger.moveTo({ x: 60, y: 500 });
				await finger.letGo();
			};
			const frames = await tabs.framesOf(act, 1, "with less movement");
			must(
				frames.every((frame) => frame.x === 0 && !frame.moves),
				"it moves for somebody who asked for less movement"
			);
		},
	},
	{
		as: "bo",
		context: MOVES,
		name: "wide",
		play: async ({ open, page, shot }) => {
			if (onPhone(page)) {
				return;
			}
			for (const { name, path } of PAGES.slice(0, 4)) {
				await open(path());
				const tabs = await tabsOf(page);
				const { active } = await tabs.look();
				const to = active === 0 ? 1 : 0;
				const frames = await tabs.framesOf(
					() => tabs.tab(to).click(),
					to,
					`${name}, a wide screen`
				);
				must(
					frames.every((frame) => frame.x === 0 && !frame.moves),
					`${name}: it slides on a wide screen`
				);
				await shot(`wide-${name}`);
			}
		},
	},
];
