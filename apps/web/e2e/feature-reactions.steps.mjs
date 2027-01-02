// What the scenes of feature-reactions.scenes.mjs do again and again: hold a
// button with a finger or a mouse, read the hearts and the chips, and use the
// emoji picker.

import assert from "node:assert/strict";

/** Longer than a hold takes. */
const HOLD_MS = 600;
export const FIRE = "🔥";
export const CLAP = "👏";

export const postOf = (page, id) =>
	page.locator(`article[data-post-id="${id}"]`).first();
export const heart = (post) =>
	post.getByRole("button", { name: /\blikes?\b/i }).first();
export const adder = (post) =>
	post.getByRole("button", { exact: true, name: "Add reaction" }).first();
/** The small tray; the full picker behind its plus has the same name. */
export const tray = (page) =>
	page
		.getByRole("dialog", { exact: true, name: "Add a reaction" })
		.filter({ has: page.locator('button[aria-label="More emoji"]') });
export const chip = (post, emoji) =>
	post.getByRole("button", { name: new RegExp(`^${emoji} \\d+ reaction`) });
export const picker = (page) => page.locator("[data-emoji-panel]");
export const search = (page) =>
	picker(page).getByRole("searchbox", { name: "Search emoji" });

export async function write(person, body, more) {
	const made = await person.call("POST", "/community/feed", { body, ...more });
	assert.ok(made?.id, `"${body}" was not saved`);
	return made.id;
}

export async function react(person, id, emoji, on = true) {
	const saved = await person.call("POST", `/community/feed/${id}/reactions`, {
		emoji,
		on,
	});
	assert.ok(saved?.reactions, `${person.handle} could not react`);
}

async function middleOf(button) {
	await button.scrollIntoViewIfNeeded();
	const box = await button.boundingBox();
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** One finger on the page. Only Chromium can move a real one for a test. */
async function fingerOf(page, button, at) {
	const chromium = page.context().browser().browserType().name() === "chromium";
	if (chromium) {
		const client = await page.context().newCDPSession(page);
		const touch = (type, points) =>
			client.send("Input.dispatchTouchEvent", { touchPoints: points, type });
		return {
			down: () => touch("touchStart", [at]),
			move: (to) => touch("touchMove", [to]),
			up: () => touch("touchEnd", []),
		};
	}
	const send = (type, { x, y }, detail) =>
		button.dispatchEvent(type, {
			bubbles: true,
			button: 0,
			cancelable: true,
			clientX: x,
			clientY: y,
			detail,
			isPrimary: true,
			pointerId: 7,
			pointerType: "touch",
		});
	let taken = false;
	return {
		down: () => send("pointerdown", at),
		// The browser takes the finger over for its scroll, and no tap follows.
		move: async (to) => {
			if (!taken) {
				taken = true;
				await send("pointercancel", to);
			}
		},
		up: async () => {
			if (taken) {
				return;
			}
			await send("pointerup", at);
			await send("click", at, 1);
		},
	};
}

/** Holds a button, with a finger on a phone and the mouse on a computer. */
export async function hold(page, button, touch) {
	const at = await middleOf(button);
	if (touch) {
		const finger = await fingerOf(page, button, at);
		await finger.down();
		await page.waitForTimeout(HOLD_MS);
		await finger.up();
		return;
	}
	await page.mouse.move(at.x, at.y);
	await page.mouse.down();
	await page.waitForTimeout(HOLD_MS);
	await page.mouse.up();
}

/** A scroll that starts with the finger on the button. */
export async function scrollFrom(page, button) {
	const at = await middleOf(button);
	const finger = await fingerOf(page, button, at);
	await finger.down();
	for (let step = 1; step <= 6; step++) {
		await finger.move({ x: at.x, y: at.y - step * 12 });
		await page.waitForTimeout(100);
	}
	await finger.up().catch(() => null);
}

/** The heart shows this many likes, and whether the viewer's is one. */
export async function likesAre(post, count, liked) {
	const button = heart(post);
	await assertSoon(async () => {
		assert.equal(await button.getAttribute("aria-pressed"), String(liked));
		const label = await button.getAttribute("aria-label");
		assert.equal(Number(label.match(/\d+/)?.[0] ?? 0), count, label);
	});
}

/** The chip shows this count; 0 is no chip at all. */
export async function chipIs(post, emoji, count, mine) {
	const button = chip(post, emoji);
	await assertSoon(async () => {
		if (count === 0) {
			assert.equal(await button.count(), 0, `${emoji} is still there`);
			return;
		}
		const label = await button.getAttribute("aria-label", { timeout: 1000 });
		assert.match(label, new RegExp(` ${count} reaction`));
		assert.equal(await button.getAttribute("aria-pressed"), String(mine));
	});
}

/** Tries again until it holds, for up to five seconds. */
export async function assertSoon(check) {
	for (let tries = 0; ; tries++) {
		try {
			await check();
			return;
		} catch (error) {
			if (tries >= 20) {
				throw error;
			}
			await new Promise((resolve) => setTimeout(resolve, 250));
		}
	}
}

/** The whole of it is inside the window. */
export async function insideWindow(page, part) {
	const box = await part.boundingBox();
	const { height, width } = page.viewportSize();
	const inside =
		box &&
		box.x >= 0 &&
		box.y >= 0 &&
		box.x + box.width <= width &&
		box.y + box.height <= height + 1;
	assert.ok(inside, `outside the window: ${JSON.stringify(box)}`);
}

/** Opens the picker from its button, finds an emoji by name and takes it. */
export async function pickEmoji(page, from, words, name) {
	await from.getByRole("button", { exact: true, name: "Add emoji" }).click();
	await search(page).fill(words);
	await picker(page).getByRole("button", { exact: true, name }).click();
	await picker(page).waitFor({ state: "detached" });
}

/** Presses a row of the "..." menu of one post or article. */
export async function choose(page, from, name) {
	await from
		.getByRole("button", { name: /^More for / })
		.first()
		.click();
	await page
		.getByRole("menuitem", { name })
		.or(page.getByRole("dialog").getByRole("button", { name }))
		.first()
		.click();
}
