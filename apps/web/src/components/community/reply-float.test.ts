import { describe, expect, test } from "bun:test";
import {
	canSendReply,
	fitTextarea,
	KEYBOARD_MIN_INSET,
	keyboardBottom,
	keyboardInset,
	REPLY_LIFT_GAP,
	REPLY_MAX_HEIGHT,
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

describe("canSendReply", () => {
	test("needs words and no send in flight", () => {
		expect(canSendReply("  ", false)).toBe(false);
		expect(canSendReply("Nice work", true)).toBe(false);
		expect(canSendReply("Nice work", false)).toBe(true);
	});
});
