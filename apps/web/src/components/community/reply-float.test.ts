import { describe, expect, test } from "bun:test";
import {
	canSendReply,
	cornerMargin,
	corners,
	fitTextarea,
	KEYBOARD_MIN_INSET,
	keyboardBottom,
	keyboardInset,
	REPLY_LIFT_GAP,
	REPLY_MAX_HEIGHT,
	reachesInto,
	replyLift,
} from "./reply-float";

describe("keyboardInset", () => {
	test("is zero when the visual viewport fills the page", () => {
		expect(
			keyboardInset({
				layoutHeight: 800,
				viewportHeight: 800,
				viewportOffsetTop: 0,
			})
		).toBe(0);
	});

	test("is the height the keyboard covers", () => {
		expect(
			keyboardInset({
				layoutHeight: 800,
				viewportHeight: 500,
				viewportOffsetTop: 0,
			})
		).toBe(300);
	});

	test("subtracts the page scroll of the visual viewport", () => {
		expect(
			keyboardInset({
				layoutHeight: 800,
				viewportHeight: 500,
				viewportOffsetTop: 100,
			})
		).toBe(200);
	});

	test("never goes negative or NaN", () => {
		expect(
			keyboardInset({
				layoutHeight: 800,
				viewportHeight: 820,
				viewportOffsetTop: 0,
			})
		).toBe(0);
		expect(
			keyboardInset({
				layoutHeight: 800,
				viewportHeight: Number.NaN,
				viewportOffsetTop: 0,
			})
		).toBe(0);
	});
});

describe("keyboardBottom", () => {
	test("leaves the resting position when only browser chrome shrinks the view", () => {
		expect(keyboardBottom(0)).toBeNull();
		expect(keyboardBottom(KEYBOARD_MIN_INSET - 1)).toBeNull();
	});

	test("sits just above an open keyboard", () => {
		expect(keyboardBottom(300)).toBe(308);
	});

	test("takes off the scroll area's bottom padding, since the box sticks to it", () => {
		expect(keyboardBottom(300, 96)).toBe(212);
		expect(keyboardBottom(KEYBOARD_MIN_INSET, 500)).toBe(0);
	});
});

describe("fitTextarea", () => {
	test("grows with the content", () => {
		expect(fitTextarea(64)).toEqual({ height: 64, scrolls: false });
	});

	test("stops at the maximum and scrolls", () => {
		expect(fitTextarea(400)).toEqual({
			height: REPLY_MAX_HEIGHT,
			scrolls: true,
		});
	});

	test("does not scroll at exactly the maximum", () => {
		expect(fitTextarea(REPLY_MAX_HEIGHT).scrolls).toBe(false);
	});
});

describe("replyLift", () => {
	test("is nothing when no box is in view", () => {
		expect(replyLift([])).toBe(0);
	});

	test("clears the tallest box by a gap", () => {
		expect(replyLift([56, 120.4])).toBe(120 + REPLY_LIFT_GAP);
	});
});

describe("corners", () => {
	test("is the button with its edge and its gap, 24px from the edge on desktop", () => {
		expect(corners(1440).button).toEqual({ height: 88, width: 88 });
		expect(corners(1023).button).toEqual({ height: 184, width: 80 });
	});

	test("gives toasts their own width, and the whole screen on a phone", () => {
		expect(corners(1440).toasts.width).toBe(392);
		expect(corners(820).toasts.width).toBe(384);
		expect(corners(390).toasts.width).toBe(390);
	});
});

describe("cornerMargin", () => {
	test("leaves only the bottom right corner of the screen", () => {
		expect(
			cornerMargin({ height: 88, width: 88 }, { height: 900, width: 1440 })
		).toBe("-812px 0px 0px -1352px");
	});

	test("never asks for more than the screen", () => {
		expect(
			cornerMargin({ height: 184, width: 390 }, { height: 120, width: 390 })
		).toBe("-0px 0px 0px -0px");
	});
});

describe("reachesInto", () => {
	const screen = { height: 900, width: 1440 };
	const box = (left: number, top: number, width: number, height: number) => ({
		bottom: top + height,
		height,
		left,
		right: left + width,
		top,
	});
	const corner = { height: 88, width: 88 };

	test("is false for a composer in the middle, however tall it is", () => {
		expect(reachesInto(corner, box(400, 820, 640, 56), screen)).toBe(false);
		expect(reachesInto(corner, box(400, 400, 640, 476), screen)).toBe(false);
	});

	test("is true as soon as a part lies in the corner", () => {
		expect(reachesInto(corner, box(700, 820, 660, 56), screen)).toBe(true);
	});

	test("is false for one below the screen or with no height", () => {
		expect(reachesInto(corner, box(700, 900, 700, 56), screen)).toBe(false);
		expect(reachesInto(corner, box(700, 850, 700, 0), screen)).toBe(false);
	});
});

describe("canSendReply", () => {
	test("needs words and no send in flight", () => {
		expect(canSendReply("  ", false)).toBe(false);
		expect(canSendReply("Nice work", true)).toBe(false);
		expect(canSendReply("Nice work", false)).toBe(true);
	});
});
