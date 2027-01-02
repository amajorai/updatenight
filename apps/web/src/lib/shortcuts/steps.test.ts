import { describe, expect, test } from "bun:test";
import { type Box, startFrom, stepFrom } from "./steps";

function box(left: number, top: number, height = 100): Box {
	return { bottom: top + height, left, top };
}

const LIST = [box(0, -300), box(0, 100), box(0, 400)];
/** Two lines of three cards, the last of a different height. */
const GRID = [
	box(0, 0),
	box(200, 0),
	box(400, 0),
	box(0, 120),
	box(200, 120),
	box(400, 120, 160),
];

describe("a step through a list", () => {
	test("J and K follow the order of the list and stop at its ends", () => {
		expect(stepFrom(LIST, 0, "next")).toBe(1);
		expect(stepFrom(LIST, 2, "next")).toBe(-1);
		expect(stepFrom(LIST, 1, "previous")).toBe(0);
		expect(stepFrom(LIST, 0, "previous")).toBe(-1);
	});

	test("the arrows go up and down in a list, and not sideways", () => {
		expect(stepFrom(LIST, 0, "down")).toBe(1);
		expect(stepFrom(LIST, 2, "up")).toBe(1);
		expect(stepFrom(LIST, 1, "left")).toBe(-1);
		expect(stepFrom(LIST, 2, "down")).toBe(-1);
	});

	test("the arrows go the way they point in a grid of cards", () => {
		expect(stepFrom(GRID, 1, "down")).toBe(4);
		expect(stepFrom(GRID, 4, "up")).toBe(1);
		expect(stepFrom(GRID, 4, "right")).toBe(5);
		expect(stepFrom(GRID, 5, "left")).toBe(4);
		expect(stepFrom(GRID, 2, "right")).toBe(-1);
		expect(stepFrom(GRID, 3, "left")).toBe(-1);
	});
});

describe("the first step", () => {
	test("goes to the first row that starts on the screen", () => {
		expect(startFrom(LIST, 800, "next")).toBe(1);
	});

	test("goes to the row that fills the screen", () => {
		expect(startFrom([box(0, -2000), box(0, -900, 5000)], 800, "next")).toBe(1);
	});

	test("J goes to the nearest below the screen, K to the nearest above", () => {
		const apart = [box(0, -900), box(0, -500), box(0, 3000), box(0, 3300)];
		expect(startFrom(apart, 800, "next")).toBe(2);
		expect(startFrom(apart, 800, "previous")).toBe(1);
		expect(startFrom([box(0, -500)], 800, "next")).toBe(-1);
		expect(startFrom([box(0, 3000)], 800, "previous")).toBe(-1);
	});
});
