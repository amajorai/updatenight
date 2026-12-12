import { describe, expect, test } from "bun:test";
import { listTopScroll, nearsEnd } from "./scroll-area";

describe("listTopScroll", () => {
	test("goes up to the top of the list for a reader further down", () => {
		// The list starts 1800px above the view: scroll from 2400 to 600.
		expect(listTopScroll({ listTop: -1800, scrollTop: 2400 })).toBe(600);
		expect(listTopScroll({ gap: 12, listTop: -1800, scrollTop: 2400 })).toBe(
			588
		);
	});

	test("counts from the top of the scroll area", () => {
		expect(
			listTopScroll({ listTop: -1736, scrollTop: 2400, viewTop: 64 })
		).toBe(600);
	});

	test("never scrolls down to the list, and never past the page top", () => {
		expect(listTopScroll({ listTop: 600, scrollTop: 0 })).toBe(0);
		expect(listTopScroll({ listTop: 300, scrollTop: 100 })).toBe(100);
		expect(listTopScroll({ gap: 40, listTop: 10, scrollTop: 20 })).toBe(0);
	});

	test("goes down to the list when upOnly is off", () => {
		expect(
			listTopScroll({ gap: 12, listTop: 600, scrollTop: 0, upOnly: false })
		).toBe(588);
		expect(
			listTopScroll({ gap: 12, listTop: 5, scrollTop: 0, upOnly: false })
		).toBe(0);
	});
});

const entry = (top: number, isIntersecting = true) => ({
	boundingClientRect: { top },
	isIntersecting,
});

describe("nearsEnd", () => {
	test("loads while the end of the list is below the reader", () => {
		expect(nearsEnd(entry(900))).toBe(true);
		expect(nearsEnd(entry(2000))).toBe(true);
	});

	test("loads when the end of the list sits at the top edge", () => {
		expect(nearsEnd(entry(64), 64)).toBe(true);
	});

	test("does not load for a reader already past the list", () => {
		expect(nearsEnd(entry(-315))).toBe(false);
		expect(nearsEnd(entry(10), 64)).toBe(false);
	});

	test("does not load while the end is out of range", () => {
		expect(nearsEnd(entry(5000, false))).toBe(false);
	});
});
