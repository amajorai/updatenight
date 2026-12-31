import { describe, expect, it } from "bun:test";
import { trayPlace } from "./tray-place";

const insets = { bottom: 34, left: 0, right: 0, top: 47 };
const screen = { height: 844, width: 390 };
const place = (x: number, y: number, over = {}) =>
	trayPlace({
		anchor: { height: 28, width: 50, x, y },
		buttons: 7,
		insets,
		screen,
		...over,
	});

describe("the place of the reaction tray", () => {
	it("is above the heart, 8 points from the edge of the screen", () => {
		expect(place(16, 500)).toEqual({
			height: 52,
			left: 8,
			top: 440,
			width: 316,
		});
		expect(place(330, 500).left).toBe(390 - 8 - 316);
	});

	it("is in the middle over a heart with room on both sides", () => {
		expect(place(375, 500, { screen: { height: 1100, width: 800 } }).left).toBe(
			242,
		);
	});

	it("is below a heart at the top of the screen", () => {
		expect(place(16, 114).top).toBe(114 + 28 + 8);
		expect(place(16, 115).top).toBe(55);
	});

	it("takes a second row on a narrow screen", () => {
		const narrow = place(16, 400, { screen: { height: 568, width: 320 } });
		expect(narrow.width).toBe(6 * 44 + 8);
		expect(narrow.height).toBe(2 * 44 + 8);
		expect(narrow.left + narrow.width).toBeLessThanOrEqual(312);
	});
});
