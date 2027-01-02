// What a finger and a tap do to a row of tabs, for
// feature-sliding-tabs.scenes.mjs: one finger that can rest on its way, and
// where the tabs, their mark and what they show stand in every frame.

import { must } from "./phone-drawers.steps.mjs";

const STEP_MS = 16;
/** A slide takes 320 ms; a page of its own needs longer to come. */
const OVER_MS = 15_000;
const NEAR_PX = 2;
/** A page that still loads has no scroll bar, so it is this much wider. */
const BAR_PX = 12;
/** The finger moves this far before the browser and the page follow. */
const LOCK_PX = 28;

/**
 * One finger on the page that stays down between two moves. It says itself how
 * much time goes by, so a slow machine does not make a flick slow.
 */
export async function putFinger(page, from) {
	const client = await page.context().newCDPSession(page);
	const touch = (type, touchPoints) =>
		client.send("Input.dispatchTouchEvent", {
			timestamp: clock / 1000,
			touchPoints,
			type,
		});
	let at = from;
	let clock = Date.now();
	await touch("touchStart", [at]);
	return {
		letGo: (rested = 200) => {
			clock += rested;
			return touch("touchEnd", []);
		},
		moveTo: async (to, steps = 12) => {
			const start = at;
			for (let step = 1; step <= steps; step++) {
				await page.waitForTimeout(STEP_MS);
				clock += STEP_MS;
				at = {
					x: start.x + ((to.x - start.x) * step) / steps,
					y: start.y + ((to.y - start.y) * step) / steps,
				};
				await touch("touchMove", [at]);
			}
		},
	};
}

/** The tabs of the page itself, not of a dialog over it. */
const ON_PAGE = "main [data-swipe-tabs]";

/** In the page: `lookAtTabs()` says where everything of its tabs stands. */
function teachPage(within) {
	globalThis.lookAtTabs = () => {
		const area = document.querySelector(within);
		const row = area?.querySelector("[data-tab-row]");
		const frame = area?.querySelector("[data-tab-slide]");
		const tabs = [...(row?.querySelectorAll("[data-tab]") ?? [])];
		const active = tabs.findIndex((tab) =>
			tab.matches("[aria-current], [aria-selected=true]")
		);
		if (!(row && frame && active >= 0)) {
			return null;
		}
		const leftOf = (element) => element?.getBoundingClientRect().left ?? null;
		const layer = row.querySelector("[data-tab-mark]");
		const own = tabs[active].getBoundingClientRect();
		let mark = { left: own.left, width: own.width };
		if (layer) {
			const box = layer.getBoundingClientRect();
			const [, right, , left] = getComputedStyle(layer)
				.clipPath.slice("inset(".length)
				.split(" ")
				.map(Number.parseFloat);
			mark = { left: box.left + left, width: box.width - left - right };
		}
		const beside = frame.querySelector("[data-tab-beside], [data-tab-leaving]");
		const track = frame.firstElementChild;
		const view = area.closest("main, [role=dialog]") ?? document.body;
		const { bottom } = frame.getBoundingClientRect();
		return {
			active,
			beside: leftOf(beside) === null ? null : leftOf(beside) - leftOf(track),
			// Whether the other tab lies over the foot of the page.
			covers:
				beside !== null &&
				frame.style.overflowY !== "clip" &&
				bottom < innerHeight &&
				beside.getBoundingClientRect().bottom > bottom + 1,
			mark,
			moves: layer !== null,
			rowTop: row.getBoundingClientRect().top,
			tabs: tabs.map((tab) => {
				const box = tab.getBoundingClientRect();
				return { left: box.left, value: tab.dataset.tab, width: box.width };
			}),
			// A scroll bar takes a little of the screen here, not on a phone.
			view: view.clientWidth,
			wide: frame.style.overflowX === "clip",
			x: new DOMMatrix(getComputedStyle(track).transform).m41,
		};
	};
	// A slow machine may draw no frame of a slide, so its start is noted too.
	new MutationObserver((changes) => {
		globalThis.tabsSlid ||= changes.some(
			({ target }) => target.dataset.sliding === "on"
		);
	}).observe(document.documentElement, {
		attributeFilter: ["data-sliding"],
		subtree: true,
	});
	globalThis.watchTabs = () => {
		const frames = [];
		globalThis.tabFrames = frames;
		globalThis.tabsSlid = false;
		const step = () => {
			if (globalThis.tabFrames === frames) {
				frames.push(globalThis.lookAtTabs());
				requestAnimationFrame(step);
			}
		};
		step();
	};
}

/** Everything about the tabs in a box of a page that was just opened. */
export async function tabsOf(page, area = ON_PAGE) {
	const row = page.locator(area).first().locator("[data-tab-row]").first();
	await row.waitFor();
	await page.evaluate(teachPage, area);
	const look = () => page.evaluate(() => globalThis.lookAtTabs());

	/** Once all stands still, with the tab at `index` chosen. */
	const settled = async (index, words) => {
		await page
			.waitForFunction(
				(wanted) => {
					const now = globalThis.lookAtTabs();
					return (
						now?.active === wanted &&
						now.x === 0 &&
						!now.moves &&
						!now.wide &&
						now.beside === null
					);
				},
				index,
				{ timeout: OVER_MS }
			)
			.catch(async () => {
				throw new Error(
					`${words}: not at rest on tab ${index}, ${JSON.stringify(await look())}`
				);
			});
		return look();
	};

	/** Every frame the page draws while `act` runs and until it is over. */
	const framesOf = async (act, index, words) => {
		await page.evaluate(() => globalThis.watchTabs());
		await act();
		await settled(index, words);
		return page.evaluate(() => {
			const frames = globalThis.tabFrames;
			globalThis.tabFrames = null;
			return frames.filter(Boolean);
		});
	};

	/** Whether a slide began since the last look at every frame. */
	const slid = () => page.evaluate(() => globalThis.tabsSlid);

	const tab = (index) => row.locator("[data-tab]").nth(index);

	return { framesOf, look, settled, slid, tab };
}

/** A place where a finger can pull the tabs: no list of its own, no field. */
export function freeSpot(page, within = ON_PAGE) {
	return page.evaluate((selector) => {
		const area = document.querySelector(selector);
		const row = area.querySelector("[data-tab-row]").getBoundingClientRect();
		const own = (target) => {
			for (
				let node = target;
				node && node !== area && node.tagName !== "MAIN";
				node = node.parentElement
			) {
				const style = getComputedStyle(node);
				if (
					style.touchAction.includes("pan-y") ||
					(node.scrollWidth > node.clientWidth &&
						["auto", "scroll"].includes(style.overflowX)) ||
					node.matches("input, textarea, video, [contenteditable=true]")
				) {
					return true;
				}
			}
			return false;
		};
		const home = area.closest("main, [role=dialog]");
		for (let y = Math.max(row.bottom, 0) + 40; y < innerHeight - 90; y += 20) {
			const spots = [60, 195, 330].map((x) => document.elementFromPoint(x, y));
			if (spots.every((spot) => home.contains(spot) && !own(spot))) {
				return y;
			}
		}
		return null;
	}, within);
}

/**
 * The slide was seen on its way and never went back. `least` is in how many
 * places it has to be seen.
 */
export function mustSlide(frames, side, words, least = 3) {
	const moving = frames.filter((frame) => frame.moves || frame.x !== 0);
	const places = new Set(moving.map((frame) => Math.round(frame.x)));
	must(places.size >= least, `${words}: it did not slide, ${[...places]}`);
	const marks = new Set(moving.map((frame) => Math.round(frame.mark.left)));
	must(marks.size >= least, `${words}: the mark did not slide, ${[...marks]}`);
	// The new page comes from its own side and the old one leaves by the other.
	for (const { beside, covers, view, x } of moving) {
		must(!covers, `${words}: the other tab lies over the foot, ${x}`);
		must(
			beside === null || Math.abs(Math.abs(beside) - view) <= BAR_PX,
			`${words}: the other tab stands at ${beside} with the page at ${x}`
		);
	}
	const way = moving.map((frame) => frame.mark.left + 0.001);
	const back = way.findIndex(
		(left, at) => at > 0 && (left - way[at - 1]) * side < -60
	);
	must(back < 0, `${words}: the mark went back, ${way.map(Math.round)}`);
}

/** The row of tabs stood still on the screen the whole time. */
export function mustKeepRow(frames, words) {
	const tops = frames.map((frame) => frame.rowTop);
	const far = Math.max(...tops) - Math.min(...tops);
	must(far <= NEAR_PX, `${words}: the row of tabs moved ${far} px`);
}

/** The page is where the finger is, the other tab beside it, the mark too. */
export function mustFollow(now, { from, moved, to }, words) {
	const far = Math.abs(now.x - moved);
	must(far <= LOCK_PX, `${words}: the page is at ${now.x}, not ${moved}`);
	const beside = moved < 0 ? now.view : -now.view;
	must(
		now.beside !== null && Math.abs(now.beside - beside) <= NEAR_PX,
		`${words}: the other tab stands at ${now.beside}`
	);
	must(!now.covers, `${words}: the other tab lies over the foot`);
	const part = Math.abs(now.x) / now.view;
	const width =
		now.tabs[from].width + (now.tabs[to].width - now.tabs[from].width) * part;
	const left =
		now.tabs[from].left + (now.tabs[to].left - now.tabs[from].left) * part;
	must(
		Math.abs(now.mark.width - width) <= NEAR_PX &&
			Math.abs(now.mark.left - left) <= NEAR_PX,
		`${words}: the mark is ${JSON.stringify(now.mark)}, not ${left} and ${width} wide`
	);
}
