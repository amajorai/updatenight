// What a person does with a name that changes in place, for
// feature-rename.scenes.mjs: starts it, types, and looks at what comes of it.

import assert from "node:assert/strict";

const isPhone = (view) => view.width < 500;
/** Below this, a phone zooms into a field. */
const NO_ZOOM_PX = 16;

export const nameField = (page, label) =>
	page.getByRole("textbox", { exact: true, name: label });

/** The name as a button, which a click turns into a field. */
export const nameButton = (place, name) =>
	place.getByRole("button", { exact: true, name });

export const says = (page, words) =>
	page
		.locator("[data-sonner-toast]")
		.filter({ hasText: words })
		.first()
		.waitFor();

/** A row of an open menu: a menu item, on a phone a button in the drawer. */
export const menuRow = (page, name) =>
	page
		.getByRole("menuitem", { name })
		.or(page.getByRole("dialog").getByRole("button", { name }));

/** Where the words start, and how much room their line has. */
export const wordsAt = (place) =>
	place.evaluate((node) => {
		const box = node.getBoundingClientRect();
		const style = getComputedStyle(node);
		const px = (name) => Number.parseFloat(style[name]);
		// The page scrolls inside a part of it, not in the window.
		let scrolled = 0;
		for (let on = node.parentElement; on; on = on.parentElement) {
			scrolled += on.scrollTop;
		}
		return {
			height: box.height - px("paddingTop") - px("paddingBottom"),
			size: px("fontSize"),
			x: box.x + px("paddingLeft"),
			// On the page: a click further down scrolls it.
			y: box.y + scrolled + px("paddingTop"),
		};
	});

/** The words stand where they stood before the editing started. */
export function sameSpot(before, now, what) {
	for (const key of ["height", "size", "x", "y"]) {
		assert.ok(
			Math.abs(before[key] - now[key]) <= 1,
			`${what}: ${key} went from ${before[key]} to ${now[key]}`
		);
	}
}

const chosen = (field) =>
	field.evaluate((node) => [
		node.selectionStart,
		node.selectionEnd,
		node.value.length,
		node.value.slice(node.selectionStart, node.selectionEnd),
	]);

/** F2 starts nothing while the name before it is still being saved. */
export async function pressRename(page, label) {
	const field = nameField(page, label);
	for (let tries = 0; tries < 20 && !(await field.isVisible()); tries++) {
		await page.keyboard.press("F2");
		await page.waitForTimeout(250);
	}
}

/** The field is open and has the focus, with all of its text selected. */
export async function started(page, label, view) {
	const field = nameField(page, label);
	await field.waitFor();
	// A menu that closes gives the focus back a moment later.
	await page.waitForTimeout(400);
	assert.equal(await field.count(), 1, `${label}: the field is gone again`);
	assert.ok(
		await field.evaluate((node) => node === document.activeElement),
		`${label}: the field has no focus`
	);
	const [from, to, length] = await chosen(field);
	assert.deepEqual([from, to], [0, length], `${label}: not all is selected`);
	if (isPhone(view)) {
		const { size } = await wordsAt(field);
		assert.ok(size >= NO_ZOOM_PX, `${label}: ${size}px, a phone zooms in`);
	}
	return field;
}

/** A second click puts the cursor there, a double click takes a word. */
export async function clicksInside(field) {
	const spot = { x: 30, y: 12 };
	await field.click({ position: spot });
	const [from, to, length] = await chosen(field);
	assert.equal(from, to, "a second click still has text selected");
	assert.ok(from > 0 && from < length, `the cursor went to ${from}`);
	// Two clicks close together are a double click: wait that out first.
	await field.page().waitForTimeout(700);
	await field.dblclick({ position: spot });
	const [, , , word] = await chosen(field);
	assert.match(word, /^\w+ ?$/, `a double click took "${word}"`);
}

/** The Enter and the Escape of an input method end nothing. */
export async function imeKeys(field) {
	const text = await field.inputValue();
	for (const key of ["Enter", "Escape"]) {
		for (const how of [{ isComposing: true }, { keyCode: 229 }]) {
			await field.evaluate(
				(node, init) => node.dispatchEvent(new KeyboardEvent("keydown", init)),
				{ bubbles: true, cancelable: true, key, ...how }
			);
		}
	}
	await field.page().waitForTimeout(200);
	assert.equal(await field.count(), 1, "an input method's key ended it");
	assert.equal(await field.inputValue(), text);
}

/**
 * The address answers that it can not now, until the function that comes back
 * is called. Only what changes something is stopped.
 */
export async function failing(page, address) {
	await page.route(address, (route) =>
		route.request().method() === "PATCH"
			? route.fulfill({
					body: JSON.stringify({ error: "internal_error" }),
					contentType: "application/json",
					headers: {
						"access-control-allow-credentials": "true",
						"access-control-allow-origin": new URL(page.url()).origin,
					},
					status: 503,
				})
			: route.fallback()
	);
	return () => page.unroute(address);
}

/** Waits until `read` answers `wanted`: the name was saved on the server. */
export async function saved(page, read, wanted) {
	let found;
	for (let left = 20; left > 0; left -= 1) {
		found = await read();
		if (found === wanted) {
			return;
		}
		await page.waitForTimeout(250);
	}
	assert.equal(found, wanted, "the server has another name");
}
