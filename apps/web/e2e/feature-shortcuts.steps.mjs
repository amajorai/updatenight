// Steps of feature-shortcuts.scenes.mjs: pressing the keys, and what they chose
// or opened.

import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";

const PATIENCE_MS = 10_000;

/** Waits until the page says so, or stops with these words. */
export async function until(what, check) {
	const end = Date.now() + PATIENCE_MS;
	let last;
	while (Date.now() < end) {
		last = await check();
		if (last === true) {
			return;
		}
		await wait(100);
	}
	throw new Error(`${what}: ${JSON.stringify(last)}`);
}

/** The words of the row that the keys chose. */
export const chosen = (page) =>
	page.evaluate(
		() => document.activeElement?.closest("[data-key-row]")?.textContent ?? null
	);

/** Presses a key and waits until the row with these words is the chosen one. */
export async function choose(page, key, words) {
	await rows(page).first().waitFor();
	await page.keyboard.press(key);
	await until(`${key} did not choose "${words}"`, async () => {
		const row = await chosen(page);
		return row?.includes(words) || row;
	});
}

/** The chosen row is on the screen, clear of the edges. */
export async function isInSight(page) {
	const { bottom, height, top } = await page.evaluate(() => {
		const box = document.activeElement
			.closest("[data-key-row]")
			.getBoundingClientRect();
		return { bottom: box.bottom, height: window.innerHeight, top: box.top };
	});
	assert.ok(
		top >= 0 && (bottom <= height || top < height / 2),
		`the chosen row is at ${top} to ${bottom} of ${height}`
	);
}

/** Goes to a page with two keys. */
export async function go(page, letter, address) {
	await page.keyboard.press("g");
	await page.keyboard.press(letter);
	await page.waitForURL((url) => url.pathname === address);
}

export const rows = (page) =>
	page.locator("[data-key-row]").filter({ visible: true });
export const pathOf = (page) => new URL(page.url()).pathname;
export const help = (page) =>
	page.getByRole("dialog", { name: "Keyboard shortcuts" });
export const search = (page) => page.getByRole("dialog", { name: "Search" });

/** What the list behind "?" says works here. */
export async function listed(page) {
	await page.keyboard.press("?");
	await help(page).waitFor();
	return help(page)
		.locator("[data-shortcut-line]")
		.evaluateAll((lines) =>
			lines.map((line) => line.dataset.shortcutLine).toSorted()
		);
}

/**
 * Closes the list. On a phone it is a drawer: a moment after it is gone it
 * takes its step back in the history and gives the focus back.
 */
export async function closeHelp(page) {
	await page.keyboard.press("Escape");
	await help(page).waitFor({ state: "hidden" });
	await page.waitForTimeout(500);
}

/** Keys do nothing before the page has the listener. */
export async function awake(page) {
	await until("the keys do not work", async () => {
		await page.keyboard.press("?");
		return help(page)
			.waitFor({ timeout: 500 })
			.then(
				() => true,
				() => false
			);
	});
	await closeHelp(page);
}
