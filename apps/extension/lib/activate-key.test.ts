import { describe, expect, it, mock } from "bun:test";
import { activates, closesPopup } from "./activate-key";

const card = { name: "card" };
const press = (key: string, target: unknown = card) => ({ key, target, currentTarget: card, preventDefault: mock(() => undefined) });

describe("keys on a card that acts as a button", () => {
	it("opens with Enter and Space, and Space does not scroll", () => {
		const space = press(" ");
		expect(activates(press("Enter"))).toBe(true);
		expect(activates(space)).toBe(true);
		expect(space.preventDefault).toHaveBeenCalledTimes(1);
	});

	it("leaves other keys, and keys on a button inside, alone", () => {
		const inside = press("Enter", { name: "save button" });
		expect(activates(press("a"))).toBe(false);
		expect(activates(inside)).toBe(false);
		expect(inside.preventDefault).not.toHaveBeenCalled();
	});
});

describe("Escape in the popup", () => {
	const escape = { defaultPrevented: false, isComposing: false, key: "Escape", keyCode: 27, target: { tagName: "INPUT" } };

	it("closes the popup", () => {
		expect(closesPopup(escape)).toBe(true);
	});

	it("does not close it while an input method shows its words", () => {
		expect(closesPopup({ ...escape, isComposing: true })).toBe(false);
		expect(closesPopup({ ...escape, keyCode: 229 })).toBe(false);
	});

	it("leaves an open select, a field that took the key, and other keys alone", () => {
		expect(closesPopup({ ...escape, target: { tagName: "SELECT" } })).toBe(false);
		expect(closesPopup({ ...escape, defaultPrevented: true })).toBe(false);
		expect(closesPopup({ ...escape, key: "a" })).toBe(false);
	});
});
