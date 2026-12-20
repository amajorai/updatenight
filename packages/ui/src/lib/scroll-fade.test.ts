import { describe, expect, test } from "bun:test";
import {
	FADE_X,
	FADE_Y,
	fadeEdges,
	isClear,
	overflowAxes,
	paintsCard,
	type ScrollBox,
	scrolls,
} from "./scroll-fade";

/** A 300 by 400 box with 1000px of content down and none sideways. */
function box(over: Partial<ScrollBox> = {}): ScrollBox {
	return {
		clientHeight: 400,
		clientWidth: 300,
		rtl: false,
		scrollHeight: 1000,
		scrollLeft: 0,
		scrollTop: 0,
		scrollWidth: 300,
		x: false,
		y: true,
		...over,
	};
}

const NO_CARD = {
	backgroundColor: "rgba(0, 0, 0, 0)",
	backgroundImage: "none",
	borderBottomWidth: "0px",
	borderLeftWidth: "0px",
	borderRightWidth: "0px",
	borderTopWidth: "0px",
	boxShadow: "none",
};

describe("fadeEdges", () => {
	test("at the top only the bottom edge fades", () => {
		expect(fadeEdges(box())).toEqual({
			bottom: FADE_Y,
			left: 0,
			right: 0,
			top: 0,
		});
	});

	test("in the middle both edges fade", () => {
		expect(fadeEdges(box({ scrollTop: 300 }))).toEqual({
			bottom: FADE_Y,
			left: 0,
			right: 0,
			top: FADE_Y,
		});
	});

	test("at the end only the top edge fades, the last row is clear", () => {
		expect(fadeEdges(box({ scrollTop: 600 }))).toEqual({
			bottom: 0,
			left: 0,
			right: 0,
			top: FADE_Y,
		});
		// Fractional scroll positions within a pixel of the end count as the end.
		expect(fadeEdges(box({ scrollTop: 599.5 })).bottom).toBe(0);
	});

	test("a box that does not overflow has no fade", () => {
		expect(fadeEdges(box({ scrollHeight: 400 }))).toEqual({
			bottom: 0,
			left: 0,
			right: 0,
			top: 0,
		});
	});

	test("a small box caps the fade at a fifth of its size", () => {
		const edges = fadeEdges(box({ clientHeight: 60, scrollTop: 10 }));
		expect(edges.top).toBe(12);
		expect(edges.bottom).toBe(12);
	});

	test("a sideways row fades left and right", () => {
		const row = box({
			clientHeight: 200,
			scrollHeight: 200,
			scrollWidth: 900,
			x: true,
			y: false,
		});
		expect(fadeEdges(row)).toEqual({
			bottom: 0,
			left: 0,
			right: FADE_X,
			top: 0,
		});
		expect(fadeEdges({ ...row, scrollLeft: 600 })).toEqual({
			bottom: 0,
			left: FADE_X,
			right: 0,
			top: 0,
		});
	});

	test("right to left, the start is the right edge", () => {
		const row = box({
			clientHeight: 200,
			rtl: true,
			scrollHeight: 200,
			scrollWidth: 900,
			x: true,
			y: false,
		});
		expect(fadeEdges(row)).toMatchObject({ left: FADE_X, right: 0 });
		expect(fadeEdges({ ...row, scrollLeft: -600 })).toMatchObject({
			left: 0,
			right: FADE_X,
		});
	});

	test("an axis the box does not scroll on never fades", () => {
		// Hidden overflow sideways: wider content, but no sideways fade.
		expect(fadeEdges(box({ scrollWidth: 900 }))).toMatchObject({
			left: 0,
			right: 0,
		});
	});
});

describe("overflowAxes", () => {
	test("names the axes with more content than room", () => {
		expect(overflowAxes(box())).toBe("y");
		expect(overflowAxes(box({ scrollHeight: 400 }))).toBe("");
		expect(overflowAxes(box({ scrollWidth: 900, x: true }))).toBe("xy");
		expect(
			overflowAxes(box({ scrollHeight: 400, scrollWidth: 900, x: true }))
		).toBe("x");
	});
});

describe("scrolls", () => {
	test("auto and scroll scroll; hidden, clip and visible do not", () => {
		expect(scrolls("auto")).toBe(true);
		expect(scrolls("scroll")).toBe(true);
		expect(scrolls("hidden")).toBe(false);
		expect(scrolls("clip")).toBe(false);
		expect(scrolls("visible")).toBe(false);
	});
});

describe("isClear", () => {
	test("reads computed colours", () => {
		expect(isClear("rgba(0, 0, 0, 0)")).toBe(true);
		expect(isClear("transparent")).toBe(true);
		expect(isClear("oklch(1 0 0 / 0)")).toBe(true);
		expect(isClear("oklch(1 0 0 / 0.035)")).toBe(false);
		expect(isClear("rgb(255, 0, 0)")).toBe(false);
		expect(isClear("rgba(10, 20, 30, 0.5)")).toBe(false);
		expect(isClear("oklch(0.98 0 0)")).toBe(false);
	});
});

describe("paintsCard", () => {
	test("a bare box takes the fade", () => {
		expect(paintsCard(NO_CARD)).toBe(false);
	});

	test("a fill, a shadow or a border is a card of its own", () => {
		expect(paintsCard({ ...NO_CARD, backgroundColor: "oklch(0.97 0 0)" })).toBe(
			true
		);
		expect(
			paintsCard({ ...NO_CARD, boxShadow: "rgba(0, 0, 0, 0.1) 0px 4px 8px" })
		).toBe(true);
		expect(paintsCard({ ...NO_CARD, borderTopWidth: "1px" })).toBe(true);
	});
});
