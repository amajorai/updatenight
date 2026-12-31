import { describe, expect, test } from "bun:test";
import { moveInGrid } from "./emoji-grid";

/** Two rows and a half, then one row and one. */
const COUNTS = [10, 5];
const COLUMNS = 4;

const from = (group: number, index: number) => (key: string) =>
	moveInGrid(COUNTS, { group, index }, key, COLUMNS);

describe("moving in the emoji grid", () => {
	test("left and right go on into the next group", () => {
		expect(from(0, 3)("ArrowRight")).toEqual({ group: 0, index: 4 });
		expect(from(0, 9)("ArrowRight")).toEqual({ group: 1, index: 0 });
		expect(from(1, 0)("ArrowLeft")).toEqual({ group: 0, index: 9 });
	});

	test("up and down keep the column", () => {
		expect(from(0, 1)("ArrowDown")).toEqual({ group: 0, index: 5 });
		expect(from(0, 9)("ArrowDown")).toEqual({ group: 1, index: 1 });
		expect(from(1, 1)("ArrowUp")).toEqual({ group: 0, index: 9 });
		expect(from(0, 5)("ArrowUp")).toEqual({ group: 0, index: 1 });
	});

	test("a short row is entered at its end", () => {
		expect(from(0, 7)("ArrowDown")).toEqual({ group: 0, index: 9 });
		expect(from(1, 3)("ArrowUp")).toEqual({ group: 0, index: 9 });
	});

	test("the ends stay, and up from the first row leaves", () => {
		expect(from(0, 0)("ArrowLeft")).toEqual({ group: 0, index: 0 });
		expect(from(1, 4)("ArrowRight")).toEqual({ group: 1, index: 4 });
		expect(from(1, 4)("ArrowDown")).toEqual({ group: 1, index: 4 });
		expect(from(0, 2)("ArrowUp")).toBeNull();
	});

	test("Home and End stay in the row, other keys do nothing", () => {
		expect(from(0, 6)("Home")).toEqual({ group: 0, index: 4 });
		expect(from(0, 5)("End")).toEqual({ group: 0, index: 7 });
		expect(from(0, 8)("End")).toEqual({ group: 0, index: 9 });
		expect(from(0, 5)("a")).toBeUndefined();
	});
});
