import { describe, expect, test } from "bun:test";
import type { CommunityComment } from "@updatenight/types";
import {
	dragHeight,
	groupThreads,
	isDoubleTap,
	mentionParts,
	SWIPE_REPLY,
	settleSheet,
	sheetHeights,
	swipeOffset,
	threadOf,
	viewRepliesLabel,
	withMention,
	withoutMention,
} from "./reply-thread-model";

function reply(id: string, parentId?: string): CommunityComment {
	return {
		author: { handle: `h-${id}`, name: id },
		body: id,
		createdAt: "2026-12-11T00:00:00.000Z",
		id,
		parentId,
	};
}

describe("groupThreads", () => {
	test("puts each answer under the reply it answers, oldest first", () => {
		const groups = groupThreads([
			reply("a"),
			reply("b"),
			reply("a1", "a"),
			reply("b1", "b"),
			reply("a2", "a"),
		]);
		expect(
			groups.map((group) => [
				group.root.id,
				group.answers.map((answer) => answer.id),
			])
		).toEqual([
			["a", ["a1", "a2"]],
			["b", ["b1"]],
		]);
	});

	test("shows an answer whose first reply is not loaded on its own", () => {
		const groups = groupThreads([reply("x1", "x"), reply("c")]);
		expect(groups.map((group) => group.root.id)).toEqual(["x1", "c"]);
	});
});

describe("threadOf", () => {
	test("an answer to an answer joins the first reply's thread", () => {
		expect(threadOf(reply("a"))).toBe("a");
		expect(threadOf(reply("a1", "a"))).toBe("a");
	});
});

describe("viewRepliesLabel", () => {
	test("counts what is still folded", () => {
		expect(viewRepliesLabel(1)).toBe("View 1 reply");
		expect(viewRepliesLabel(4)).toBe("View 4 replies");
		expect(viewRepliesLabel(4, 1)).toBe("View 3 more replies");
		expect(viewRepliesLabel(2, 1)).toBe("View 1 more reply");
	});
});

describe("mentions in the draft", () => {
	test("puts the handle in front once and swaps an earlier one", () => {
		expect(withMention("", "ada")).toBe("@ada ");
		expect(withMention("@ada nice", "ada")).toBe("@ada nice");
		expect(withMention("@bob nice", "ada")).toBe("@ada nice");
		expect(withMention("great", "ada")).toBe("@ada great");
	});

	test("takes the handle back out when the answer is cancelled", () => {
		expect(withoutMention("@ada nice", "ada")).toBe("nice");
		expect(withoutMention("nice", "ada")).toBe("nice");
	});
});

describe("mentionParts", () => {
	const known = new Set(["ada-builds", "bob"]);

	test("marks the handles of people in the thread, in any case", () => {
		expect(mentionParts("@Ada-Builds agreed, and @bob too", known)).toEqual([
			{ handle: "ada-builds", kind: "mention", text: "@Ada-Builds" },
			{ kind: "text", text: " agreed, and " },
			{ handle: "bob", kind: "mention", text: "@bob" },
			{ kind: "text", text: " too" },
		]);
	});

	test("leaves unknown handles and email addresses as text", () => {
		expect(mentionParts("mail ada@bob.dev or @someone", known)).toEqual([
			{ kind: "text", text: "mail ada@bob.dev or @someone" },
		]);
	});
});

describe("the bottom sheet", () => {
	test("rests at 60% and near the top of the visible screen", () => {
		expect(sheetHeights(800)).toEqual({ full: 752, half: 480 });
		expect(sheetHeights(300)).toEqual({ full: 276, half: 180 });
	});

	test("follows the finger and gives way slowly past full", () => {
		expect(dragHeight(480, 100, 752)).toBe(380);
		expect(dragHeight(752, -100, 752)).toBe(772);
		expect(dragHeight(100, 300, 752)).toBe(0);
	});

	test("settles at the nearer rest, or closes well below half", () => {
		const heights = { full: 752, half: 480 };
		expect(settleSheet({ ...heights, height: 700, velocity: 0 })).toBe("full");
		expect(settleSheet({ ...heights, height: 560, velocity: 0 })).toBe("half");
		expect(settleSheet({ ...heights, height: 250, velocity: 0 })).toBe(
			"closed"
		);
		// A quick flick down from full goes to half, a harder one closes it.
		expect(settleSheet({ ...heights, height: 700, velocity: 1.5 })).toBe(
			"half"
		);
		expect(settleSheet({ ...heights, height: 450, velocity: 1.5 })).toBe(
			"closed"
		);
		// A flick up from half opens it fully.
		expect(settleSheet({ ...heights, height: 520, velocity: -1 })).toBe("full");
	});
});

describe("gestures", () => {
	test("a reply follows a right swipe and resists past the end", () => {
		expect(swipeOffset(-20)).toBe(0);
		expect(swipeOffset(SWIPE_REPLY)).toBe(SWIPE_REPLY);
		expect(swipeOffset(180)).toBe(95);
	});

	test("two taps close in time and place are a double tap", () => {
		const first = { time: 1000, x: 100, y: 100 };
		expect(isDoubleTap(null, first)).toBe(false);
		expect(isDoubleTap(first, { time: 1250, x: 110, y: 105 })).toBe(true);
		expect(isDoubleTap(first, { time: 1400, x: 100, y: 100 })).toBe(false);
		expect(isDoubleTap(first, { time: 1200, x: 160, y: 100 })).toBe(false);
	});
});
