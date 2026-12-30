import { describe, expect, test } from "bun:test";
import { cardMove } from "./card-keys";

const tab = { key: "Tab", shiftKey: false };
const back = { key: "Tab", shiftKey: true };

describe("cardMove", () => {
	test("Tab on the trigger goes to the first button of the open card", () => {
		expect(cardMove({ at: -1, count: 2, ...tab })).toEqual({ stop: 0 });
	});

	test("Tab on the trigger goes on as usual with no card or nothing in it", () => {
		expect(cardMove({ at: -1, count: 0, ...tab })).toBeNull();
	});

	test("Shift+Tab and other keys on the trigger stay with the browser", () => {
		expect(cardMove({ at: -1, count: 2, ...back })).toBeNull();
		expect(
			cardMove({ at: -1, count: 2, key: "Enter", shiftKey: false })
		).toBeNull();
	});

	test("Tab moves between the buttons and leaves after the last one", () => {
		expect(cardMove({ at: 0, count: 2, ...tab })).toBeNull();
		expect(cardMove({ at: 1, count: 2, ...tab })).toBe("leave");
	});

	test("Shift+Tab on the first button goes back to the trigger", () => {
		expect(cardMove({ at: 1, count: 2, ...back })).toBeNull();
		expect(cardMove({ at: 0, count: 2, ...back })).toBe("trigger");
	});

	test("Escape in the card gives the focus back to the trigger", () => {
		expect(cardMove({ at: 1, count: 2, key: "Escape", shiftKey: false })).toBe(
			"trigger"
		);
	});
});
