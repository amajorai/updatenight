import { describe, expect, test } from "bun:test";
import { postingStreakText } from "./posting-streak";

describe("postingStreakText", () => {
	test("says nothing without a streak", () => {
		const ended = { current: 0, longest: 9, postedToday: false };
		expect(postingStreakText(undefined, true)).toBeNull();
		expect(postingStreakText(ended, true)).toBeNull();
		expect(postingStreakText(ended, false)).toBeNull();
	});

	test("shows a visitor both numbers and no hint", () => {
		expect(
			postingStreakText({ current: 5, longest: 12, postedToday: false }, false)
		).toEqual({
			hint: null,
			longest: "Longest: 12 days",
			title: "5-day posting streak",
		});
	});

	test("tells the owner whether today still needs a post", () => {
		const streak = { current: 1, longest: 1, postedToday: false };
		expect(postingStreakText(streak, true)).toEqual({
			hint: "Post today to keep it. Days end at midnight UTC.",
			longest: "Longest: 1 day",
			title: "1-day posting streak",
		});
		expect(
			postingStreakText({ ...streak, postedToday: true }, true)?.hint
		).toBe("You posted today. Days end at midnight UTC.");
	});
});
