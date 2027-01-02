import { describe, expect, it } from "bun:test";
import { type Box, capsOf, firstOf, KEYS, type KeyPress, keyFor, nameOf, stepFrom } from "./newtab-keys";

const press = (key: string, more: Partial<KeyPress> = {}): KeyPress => ({
	altKey: false,
	code: "",
	ctrlKey: false,
	key,
	metaKey: false,
	shiftKey: false,
	...more,
});

/** Two columns: three stories on the left, two tools on the right. */
const box = (left: number, top: number): Box => ({ bottom: top + 50, left, right: left + 300, top });
const page = [box(0, 100), box(0, 200), box(0, 300), box(400, 110), box(400, 290)];

describe("the keys of the new tab page", () => {
	it("names a pressed key, and leaves the browser its own shortcuts", () => {
		expect(nameOf(press("j"))).toBe("j");
		expect(nameOf(press("ArrowDown"))).toBe("down");
		expect(nameOf(press("?", { shiftKey: true }))).toBe("?");
		expect(nameOf(press("J", { shiftKey: true }))).toBeNull();
		expect(nameOf(press("ArrowDown", { shiftKey: true }))).toBeNull();
		for (const held of ["altKey", "ctrlKey", "metaKey"]) {
			expect(nameOf(press("j", { [held]: true }))).toBeNull();
		}
	});

	it("takes Caps Lock and a Russian keyboard for the same key", () => {
		expect(nameOf(press("J"))).toBe("j");
		expect(nameOf(press("о", { code: "KeyJ" }))).toBe("j");
		expect(nameOf(press("t", { code: "KeyK" }))).toBe("t");
	});

	it("knows single keys and sequences", () => {
		expect(keyFor("j", null)).toBe("next");
		expect(keyFor("left", null)).toBe("move");
		expect(keyFor("g", null)).toBe("first");
		expect(keyFor("n", "g")).toBe("news");
		expect(keyFor("j", "g")).toBeNull();
		expect(keyFor("g", "g")).toBe("first");
		expect(keyFor("n", null)).toBeNull();
		expect(keyFor("enter", null)).toBeNull();
	});

	it("has each key once", () => {
		const keys = KEYS.flatMap((key) => key.keys);
		expect(new Set(keys).size).toBe(keys.length);
		expect(new Set(KEYS.map((key) => key.id)).size).toBe(KEYS.length);
	});

	it("writes the key caps of a Mac and of other computers", () => {
		expect(capsOf("mod+enter", false)).toEqual([["Ctrl", "Enter"]]);
		expect(capsOf("mod+enter", true)).toEqual([["⌘", "Enter"]]);
		expect(capsOf("g n", false)).toEqual([["G"], ["N"]]);
	});
});

describe("moving through the items", () => {
	it("goes through all of them with J and K, and stops at the ends", () => {
		expect(stepFrom(page, 2, "next")).toBe(3);
		expect(stepFrom(page, 4, "next")).toBe(-1);
		expect(stepFrom(page, 3, "previous")).toBe(2);
		expect(stepFrom(page, 0, "previous")).toBe(-1);
	});

	it("goes the way an arrow points", () => {
		expect(stepFrom(page, 0, "down")).toBe(1);
		expect(stepFrom(page, 2, "down")).toBe(-1);
		expect(stepFrom(page, 2, "right")).toBe(4);
		expect(stepFrom(page, 3, "left")).toBe(0);
		expect(stepFrom(page, 0, "up")).toBe(-1);
		expect(stepFrom(page, 3, "right")).toBe(-1);
	});

	it("begins with the first item in the window", () => {
		expect(firstOf(page, 800)).toBe(0);
		expect(firstOf([box(0, -300), box(0, 40)], 800)).toBe(1);
		expect(firstOf([box(0, 900)], 800)).toBe(0);
		expect(firstOf([], 800)).toBe(-1);
	});
});
