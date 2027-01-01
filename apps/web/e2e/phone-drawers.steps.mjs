// What a finger does on a phone, for feature-phone-drawers.scenes.mjs: where
// the drawer stands, and a real finger that pulls, swipes and holds.

export const CARD = "[data-slot=drawer-card]";
const STEP_MS = 16;
const GROW_MS = 700;

export function must(condition, words) {
	if (!condition) {
		throw new Error(words);
	}
}

export const onPhone = (page) => page.viewportSize().width < 500;

/** Only Chromium can move a real finger for a test. */
export const hasFinger = (page) =>
	page.context().browser().browserType().name() === "chromium";

/** The drawer on top, standing still. */
export async function cardBox(page) {
	await page.waitForTimeout(GROW_MS);
	return page.locator(CARD).last().boundingBox();
}

/** At half height: no higher than half the screen, and all of it in view. */
export async function mustBeHalf(page, words) {
	const { height } = page.viewportSize();
	const box = await cardBox(page);
	must(
		box && box.height <= height / 2 + 1 && box.y + box.height <= height,
		`${words}: not at half height, ${JSON.stringify(box)}`
	);
	return box;
}

/** Pulled up: nearly the whole screen, with a strip of the page above it. */
export async function mustBeFull(page, words) {
	const { height } = page.viewportSize();
	const box = await cardBox(page);
	must(
		box &&
			box.height > height * 0.85 &&
			box.y > 0 &&
			box.y + box.height <= height,
		`${words}: not at full height, ${JSON.stringify(box)}`
	);
	return box;
}

/** The buttons at the bottom of the drawer are inside what you see of it. */
export async function mustShowButtons(page, words) {
	const card = await page.locator(CARD).last().boundingBox();
	const buttons = await page
		.locator(`${CARD} [data-slot=dialog-footer]`)
		.last()
		.boundingBox();
	must(
		buttons &&
			buttons.y >= card.y &&
			buttons.y + buttons.height <= card.y + card.height + 1,
		`${words}: the buttons are out of view`
	);
}

async function touchOf(page) {
	const client = await page.context().newCDPSession(page);
	return (type, points) =>
		client.send("Input.dispatchTouchEvent", { touchPoints: points, type });
}

/** One finger goes from one place to another and lets go. */
export async function drag(page, from, to, { steps = 20, rest = 0 } = {}) {
	const touch = await touchOf(page);
	await touch("touchStart", [from]);
	for (let step = 1; step <= steps; step++) {
		await page.waitForTimeout(STEP_MS);
		await touch("touchMove", [
			{
				x: from.x + ((to.x - from.x) * step) / steps,
				y: from.y + ((to.y - from.y) * step) / steps,
			},
		]);
	}
	await page.waitForTimeout(rest);
	await touch("touchEnd", []);
}

/** One finger stays down for a moment. */
export async function holdAt(page, at, ms = 700) {
	const touch = await touchOf(page);
	await touch("touchStart", [at]);
	await page.waitForTimeout(ms);
	await touch("touchEnd", []);
}

/**
 * As if the keyboard of a phone came up: it covers the bottom of the screen
 * and the page is told through the visual viewport.
 */
export function showKeyboard(page, covered = 336) {
	return page.evaluate((inset) => {
		Object.defineProperty(window.visualViewport, "height", {
			configurable: true,
			get: () => window.innerHeight - inset,
		});
		window.visualViewport.dispatchEvent(new Event("resize"));
	}, covered);
}
