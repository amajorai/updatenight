import { describe, expect, test } from "bun:test";
import { ariaKeys, type KeyPress, keyText, pressed, strokesOf } from "./keys";

function press(event: Partial<KeyPress>, keys: string): boolean {
	const [stroke] = strokesOf(keys);
	const plain = {
		altKey: false,
		code: "",
		ctrlKey: false,
		key: "",
		metaKey: false,
		shiftKey: false,
	};
	return stroke ? pressed({ ...plain, ...event }, stroke) : false;
}

describe("a pressed key", () => {
	test("is the letter of the list, also with Caps Lock", () => {
		expect(press({ key: "j" }, "j")).toBe(true);
		expect(press({ key: "J" }, "j")).toBe(true);
		expect(press({ key: "k" }, "j")).toBe(false);
	});

	test("is another key with Shift, Ctrl, Command or Alt", () => {
		expect(press({ key: "J", shiftKey: true }, "j")).toBe(false);
		expect(press({ ctrlKey: true, key: "j" }, "j")).toBe(false);
		expect(press({ key: "j", metaKey: true }, "j")).toBe(false);
		expect(press({ altKey: true, key: "j" }, "j")).toBe(false);
	});

	test("takes Ctrl and Command for the same key", () => {
		const keys = "mod+shift+e";
		expect(press({ ctrlKey: true, key: "E", shiftKey: true }, keys)).toBe(true);
		expect(press({ key: "e", metaKey: true, shiftKey: true }, keys)).toBe(true);
		expect(press({ ctrlKey: true, key: "e" }, keys)).toBe(false);
	});

	test("is a sign, with or without the Shift a keyboard needs for it", () => {
		expect(press({ key: "?", shiftKey: true }, "?")).toBe(true);
		expect(press({ key: "?" }, "?")).toBe(true);
		expect(press({ key: "/", shiftKey: true }, "/")).toBe(true);
		expect(press({ key: "/", shiftKey: true }, "?")).toBe(false);
	});

	test("counts by its place on a keyboard of another script", () => {
		expect(press({ code: "KeyJ", key: "о" }, "j")).toBe(true);
		expect(press({ code: "KeyJ", key: "h" }, "j")).toBe(false);
	});

	test("has the name of the list when it types nothing", () => {
		expect(press({ key: "ArrowDown" }, "down")).toBe(true);
		expect(press({ key: " " }, "space")).toBe(true);
		expect(press({ key: "ArrowDown", shiftKey: true }, "down")).toBe(false);
	});
});

describe("the keys on the screen", () => {
	test("are those of a Mac or of the others", () => {
		expect(keyText("mod+k", false)).toBe("Ctrl+K");
		expect(keyText("mod+k", true)).toBe("⌘K");
		expect(keyText("mod+shift+e", false)).toBe("Ctrl+Shift+E");
		expect(keyText("mod+shift+e", true)).toBe("⇧⌘E");
	});

	test("say what comes after what", () => {
		expect(keyText("g n", false)).toBe("G then N");
	});

	test("are written for a screen reader, which knows no sequences", () => {
		expect(ariaKeys("mod+k")).toBe("Control+K Meta+K");
		expect(ariaKeys("mod+shift+e")).toBe("Control+Shift+E Meta+Shift+E");
		expect(ariaKeys("l")).toBe("L");
		expect(ariaKeys("g n")).toBeUndefined();
	});
});
