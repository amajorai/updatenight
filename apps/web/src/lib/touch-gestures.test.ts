import { describe, expect, test } from "bun:test";
import { tabStep } from "./touch-gestures";

describe("a swipe between tabs", () => {
	test("goes to the next tab to the left, and back to the right", () => {
		expect(tabStep(-90, 10, 200)).toBe(1);
		expect(tabStep(90, -10, 200)).toBe(-1);
	});

	test("is neither a scroll, a slip nor a slow drag", () => {
		expect(tabStep(-90, 80, 200)).toBe(0);
		expect(tabStep(-20, 0, 50)).toBe(0);
		expect(tabStep(-120, 0, 1500)).toBe(0);
	});
});
