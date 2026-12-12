import { describe, expect, test } from "bun:test";
import { swipeStep, TURN_PX } from "./use-swipe-turn";

describe("swipeStep", () => {
	test("a long drag to the left turns to the next slide", () => {
		expect(swipeStep(-(TURN_PX + 1), 4, 600)).toBe(1);
	});

	test("a long drag to the right turns to the slide before", () => {
		expect(swipeStep(TURN_PX + 1, -4, 600)).toBe(-1);
	});

	test("a short slow drag springs back", () => {
		expect(swipeStep(-30, 0, 600)).toBe(0);
	});

	test("a short quick flick still turns", () => {
		expect(swipeStep(-30, 0, 40)).toBe(1);
	});

	test("an up or down move is a scroll, not a turn", () => {
		expect(swipeStep(-80, 120, 300)).toBe(0);
	});

	test("a press that hardly moves is a click", () => {
		expect(swipeStep(-5, 0, 10)).toBe(0);
	});
});
