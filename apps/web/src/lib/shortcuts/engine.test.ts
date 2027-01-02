import { describe, expect, test } from "bun:test";
import { createShortcuts, SEQUENCE_MS } from "./engine";
import type { ShortcutId } from "./list";
import type { Place } from "./place";

const PAGE: Place = { layer: "page", typing: false };

/** A page with some shortcuts, a place for the focus and a clock. */
function page(ids: ShortcutId[], place: Partial<Place> = {}) {
	const target = new EventTarget();
	const done: ShortcutId[] = [];
	const clock = { ms: 1000 };
	const at = { ...PAGE, ...place };
	const shortcuts = createShortcuts({ look: () => at, now: () => clock.ms });
	for (const id of ids) {
		shortcuts.add(id, { run: () => done.push(id) });
	}
	shortcuts.listen(target);
	return {
		at,
		clock,
		done,
		/** Presses a key. Returns whether the page kept it from the browser. */
		press(key: string, more: Partial<KeyboardEvent> = {}) {
			const event = Object.assign(new Event("keydown", { cancelable: true }), {
				key,
				...more,
			});
			target.dispatchEvent(event);
			return event.defaultPrevented;
		},
		shortcuts,
	};
}

describe("where a shortcut works", () => {
	test("a key of the page waits while somebody types", () => {
		const { at, done, press } = page(["item.like", "search"]);
		at.typing = true;
		expect(press("l")).toBe(false);
		expect(done).toEqual([]);
		// The search opens from everywhere.
		expect(press("k", { ctrlKey: true })).toBe(true);
		expect(done).toEqual(["search"]);
	});

	test("a key of the page waits behind a dialog or a menu", () => {
		const { done, press } = page(["write", "item.like", "help", "search"], {
			layer: "covered",
		});
		for (const key of ["c", "l", "?"]) {
			expect(press(key)).toBe(false);
		}
		press("k", { metaKey: true });
		expect(done).toEqual(["search"]);
	});

	test("an entry open over a list takes the keys of an item only", () => {
		const { done, press } = page(["write", "go.news", "item.save", "help"], {
			layer: "sheet",
		});
		press("c");
		press("g");
		press("n");
		press("s");
		press("?");
		expect(done).toEqual(["item.save", "help"]);
	});

	test("a key does nothing where the page has nothing for it", () => {
		const { press, shortcuts } = page([]);
		expect(press("j")).toBe(false);
		const stop = shortcuts.add("list.next", { run: () => true });
		expect(press("j")).toBe(true);
		stop();
		expect(press("j")).toBe(false);
	});

	test("a key goes to the newest part of the page that can use it", () => {
		const { press, shortcuts } = page([]);
		const done: string[] = [];
		const state = { open: true };
		shortcuts.add("item.like", { run: () => done.push("page") });
		shortcuts.add("item.like", {
			run: () => done.push("player"),
			works: () => state.open,
		});
		press("l");
		state.open = false;
		press("l");
		expect(done).toEqual(["player", "page"]);
	});

	test("an action that had nothing to do leaves the key to the browser", () => {
		const { press, shortcuts } = page([]);
		shortcuts.add("list.arrows", { run: () => false });
		expect(press("ArrowDown")).toBe(false);
	});

	test("the keys of a word that an IME puts together stay with it", () => {
		const { done, press } = page(["item.like", "go.news"]);
		press("l", { isComposing: true });
		press("l", { keyCode: 229 });
		expect(done).toEqual([]);
	});

	test("a key that a part of the page used is not used again", () => {
		const target = new EventTarget();
		const done: string[] = [];
		target.addEventListener("keydown", (event) => event.preventDefault());
		const shortcuts = createShortcuts({ look: () => PAGE });
		shortcuts.add("item.like", { run: () => done.push("like") });
		shortcuts.listen(target);
		target.dispatchEvent(
			Object.assign(new Event("keydown", { cancelable: true }), { key: "l" })
		);
		expect(done).toEqual([]);
	});

	test("a key held down goes on in a list and acts once elsewhere", () => {
		const { done, press } = page(["list.next", "item.like"]);
		press("j");
		press("j", { repeat: true });
		press("l");
		press("l", { repeat: true });
		expect(done).toEqual(["list.next", "list.next", "item.like"]);
	});
});

describe("a sequence", () => {
	test("is one key after the other", () => {
		const { done, press } = page(["go.news", "go.launches", "item.like"]);
		press("g");
		expect(press("n")).toBe(true);
		press("g");
		press("l");
		// On its own the second key is its own shortcut again.
		press("l");
		expect(done).toEqual(["go.news", "go.launches", "item.like"]);
	});

	test("is not done without the first key", () => {
		const { done, press } = page(["go.news"]);
		press("n");
		expect(done).toEqual([]);
	});

	test("waits a moment for the second key, and no longer", () => {
		const { clock, done, press } = page(["go.news"]);
		press("g");
		clock.ms += SEQUENCE_MS - 1;
		press("n");
		press("g");
		clock.ms += SEQUENCE_MS + 1;
		press("n");
		expect(done).toEqual(["go.news"]);
	});

	test("with a wrong second key does nothing at all", () => {
		const { done, press } = page(["go.news", "item.like"]);
		press("g");
		press("l");
		expect(done).toEqual([]);
		press("n");
		expect(done).toEqual([]);
	});

	test("starts again with its first key", () => {
		const { done, press } = page(["go.news"]);
		press("g");
		press("g");
		press("n");
		expect(done).toEqual(["go.news"]);
	});

	test("lets Shift be held for a moment, and Ctrl+K through", () => {
		const { done, press } = page(["go.news", "search"]);
		press("g");
		press("Shift", { shiftKey: true });
		press("n");
		press("g");
		press("k", { ctrlKey: true });
		expect(done).toEqual(["go.news", "search"]);
	});

	test("does not start while somebody types", () => {
		const { at, done, press } = page(["go.news"]);
		at.typing = true;
		press("g");
		at.typing = false;
		press("n");
		expect(done).toEqual([]);
	});
});

describe("the list behind ?", () => {
	test("has what works on the open page, in the order of the list", () => {
		const { shortcuts } = page(["item.like", "go.news", "search"]);
		expect(shortcuts.working("page")).toEqual([
			"search",
			"go.news",
			"item.like",
		]);
		expect(shortcuts.working("sheet")).toEqual(["search", "item.like"]);
		expect(shortcuts.working("covered")).toEqual(["search"]);
	});

	test("leaves out what has nothing to act on right now", () => {
		const { shortcuts } = page([]);
		const state = { rows: 0 };
		shortcuts.add("list.next", {
			run: () => true,
			works: () => state.rows > 0,
		});
		expect(shortcuts.working("page")).toEqual([]);
		state.rows = 3;
		expect(shortcuts.working("page")).toEqual(["list.next"]);
	});

	test("has the keys that a part of the page handles itself", () => {
		const { press, shortcuts } = page([]);
		shortcuts.add("video.mute", {});
		expect(shortcuts.working("page")).toEqual(["video.mute"]);
		expect(press("m")).toBe(false);
	});

	test("a row of a menu does what the keys do", () => {
		const { done, shortcuts } = page(["help"]);
		shortcuts.run("help");
		shortcuts.run("write");
		expect(done).toEqual(["help"]);
	});
});
