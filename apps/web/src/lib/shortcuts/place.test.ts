import { describe, expect, test } from "bun:test";
import { isTypingTarget } from "./place";

describe("a key of the page", () => {
	test("is typed, not taken, inside a field", () => {
		expect(isTypingTarget({ tagName: "INPUT" })).toBe(true);
		expect(isTypingTarget({ tagName: "textarea" })).toBe(true);
		expect(isTypingTarget({ isContentEditable: true, tagName: "DIV" })).toBe(
			true
		);
		expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false);
		expect(isTypingTarget(null)).toBe(false);
	});
});
