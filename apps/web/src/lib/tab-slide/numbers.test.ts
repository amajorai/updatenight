import { describe, expect, test } from "bun:test";
import {
	axisOf,
	between,
	dragShift,
	roomAt,
	scrollToMiddle,
	speedAt,
	turnOf,
} from "./numbers";

describe("a finger on the page", () => {
	test("is a swipe or a scroll by the way it goes first", () => {
		expect(axisOf(5, -4)).toBeNull();
		expect(axisOf(-9, 4)).toBe("x");
		expect(axisOf(6, 12)).toBe("y");
	});

	test("takes the page along, and only a little past the last tab", () => {
		const last = { next: false, previous: true };
		expect(dragShift(120, last, 390)).toBe(120);
		expect(dragShift(-120, last, 390)).toBe(-30);
		expect(dragShift(500, last, 390)).toBe(390);
	});

	test("has the speed of its last moment, none after a rest", () => {
		const trail = [
			{ t: 0, x: 300 },
			{ t: 100, x: 200 },
			{ t: 150, x: 150 },
		];
		expect(speedAt(trail, 160)).toBe(-1);
		expect(speedAt(trail, 400)).toBe(0);
		expect(speedAt([], 10)).toBe(0);
	});
});

describe("letting go", () => {
	test("turns past the middle, and goes back before it", () => {
		expect(turnOf({ shift: -200, speed: 0, width: 390 })).toBe(1);
		expect(turnOf({ shift: 200, speed: 0, width: 390 })).toBe(-1);
		expect(turnOf({ shift: -150, speed: 0, width: 390 })).toBe(0);
	});

	test("turns with a flick, and a flick back stays", () => {
		expect(turnOf({ shift: -40, speed: -0.6, width: 390 })).toBe(1);
		expect(turnOf({ shift: -250, speed: 0.6, width: 390 })).toBe(0);
		expect(turnOf({ shift: 0, speed: -1, width: 390 })).toBe(0);
	});
});

describe("the foot of the page", () => {
	test("goes down early for a longer tab and comes up late for a shorter", () => {
		expect(roomAt(300, 900, 0)).toBe(300);
		expect(roomAt(300, 900, 0.25)).toBe(750);
		expect(roomAt(300, 900, 0.5)).toBe(900);
		expect(roomAt(900, 300, 0.5)).toBe(900);
		expect(roomAt(900, 300, 0.75)).toBe(750);
		expect(roomAt(900, 300, 1)).toBe(300);
	});
});

describe("the mark on the active tab", () => {
	test("moves and takes the width of the other tab on its way", () => {
		const narrow = { height: 36, left: 0, scroll: 0, top: 0, width: 60 };
		const wide = { height: 36, left: 68, scroll: 40, top: 0, width: 120 };
		expect(between(narrow, wide, 0)).toEqual(narrow);
		expect(between(narrow, wide, 0.5)).toEqual({
			height: 36,
			left: 34,
			scroll: 20,
			top: 0,
			width: 90,
		});
		expect(between(narrow, wide, 1)).toEqual(wide);
	});

	test("keeps its tab in the middle of a row that scrolls", () => {
		const row = { content: 600, view: 358 };
		expect(scrollToMiddle({ ...row, left: 0, width: 80 })).toBe(0);
		expect(scrollToMiddle({ ...row, left: 250, width: 100 })).toBe(121);
		expect(scrollToMiddle({ ...row, left: 520, width: 80 })).toBe(242);
		expect(
			scrollToMiddle({ content: 300, left: 200, view: 358, width: 80 })
		).toBe(0);
	});
});
