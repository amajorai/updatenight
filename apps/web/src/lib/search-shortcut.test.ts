import { describe, expect, test } from "bun:test";
import { createShortcuts } from "./shortcuts/engine";

const CTRL_K = { code: "KeyK", ctrlKey: true, key: "k" };

/** Presses a key on a page; `page` is a handler that ran before the search. */
function press(
	keys: Partial<KeyboardEvent>,
	page?: (event: Event) => void
): { opened: number; prevented: boolean } {
	const target = new EventTarget();
	let opened = 0;
	if (page) {
		target.addEventListener("keydown", page);
	}
	const shortcuts = createShortcuts();
	shortcuts.add("search", {
		run: () => {
			opened += 1;
		},
	});
	shortcuts.listen(target);
	const keydown = new Event("keydown", { cancelable: true });
	const event = Object.assign(keydown, keys);
	target.dispatchEvent(event);
	return { opened, prevented: event.defaultPrevented };
}

const TAKEN = { opened: 1, prevented: true };
const LEFT = { opened: 0, prevented: false };

describe("the search shortcut", () => {
	test("is Ctrl+K and Cmd+K", () => {
		expect(press(CTRL_K)).toEqual(TAKEN);
		expect(press({ code: "KeyK", key: "k", metaKey: true })).toEqual(TAKEN);
		expect(press({ code: "KeyK", key: "k" })).toEqual(LEFT);
		expect(press({ code: "KeyJ", ctrlKey: true, key: "j" })).toEqual(LEFT);
	});

	test("leaves the keys to an editor that already used them", () => {
		const { opened } = press(CTRL_K, (event) => event.preventDefault());
		expect(opened).toBe(0);
		expect(press(CTRL_K, () => undefined).opened).toBe(1);
	});

	test("acts once while the keys are held down", () => {
		expect(press({ ...CTRL_K, repeat: true })).toEqual({
			opened: 0,
			prevented: true,
		});
	});

	test("works with Caps Lock", () => {
		expect(press({ ...CTRL_K, key: "K" })).toEqual(TAKEN);
	});

	test("works with a keyboard of another script", () => {
		for (const key of ["л", "Л", "κ", "ל", "ن", "ㅏ"]) {
			expect(press({ ...CTRL_K, key })).toEqual(TAKEN);
		}
	});

	test("follows the letter on a Latin keyboard, not the place of the key", () => {
		// Dvorak: the place of K types a t, and k is where V is.
		expect(press({ ...CTRL_K, key: "t" })).toEqual(LEFT);
		expect(press({ ...CTRL_K, code: "KeyV" })).toEqual(TAKEN);
		expect(press({ ...CTRL_K, key: "é" })).toEqual(LEFT);
		expect(press({ ...CTRL_K, key: ";" })).toEqual(LEFT);
	});

	test("leaves Shift, Alt and AltGr to the browser and the keyboard", () => {
		expect(press({ ...CTRL_K, key: "K", shiftKey: true })).toEqual(LEFT);
		expect(press({ ...CTRL_K, altKey: true })).toEqual(LEFT);
	});

	test("leaves the keys to a word that is being built", () => {
		expect(press({ ...CTRL_K, isComposing: true })).toEqual(LEFT);
		expect(press({ ...CTRL_K, keyCode: 229 })).toEqual(LEFT);
	});

	test("stops when the page asks", () => {
		const target = new EventTarget();
		let opened = 0;
		const shortcuts = createShortcuts();
		shortcuts.add("search", {
			run: () => {
				opened += 1;
			},
		});
		const stop = shortcuts.listen(target);
		stop();
		target.dispatchEvent(Object.assign(new Event("keydown"), CTRL_K));
		expect(opened).toBe(0);
	});
});
