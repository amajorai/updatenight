import { describe, expect, test } from "bun:test";
import type {
	ConversationSummary,
	DirectMessageItem,
} from "@updatenight/types";
import { ApiError, OfflineError } from "./api-error";
import {
	endsRun,
	listApiPath,
	mergeList,
	mergeMessages,
	messageError,
	notListed,
	sendProblem,
	splitLinks,
	stillUnsent,
} from "./messages";

function message(id: string, sentAt: string, mine = false): DirectMessageItem {
	return { body: id, id, mine, sentAt };
}

function row(id: string, lastAt: string, unread = 0): ConversationSummary {
	return {
		id,
		last: null,
		lastAt,
		person: { handle: null, image: null, name: id },
		unread,
		waiting: false,
	};
}

describe("links in a message", () => {
	test("only web addresses become links, with their whole address", () => {
		expect(splitLinks("See https://example.com/a?b=1. Bye")).toEqual([
			{ start: 0, text: "See " },
			{
				href: "https://example.com/a?b=1",
				start: 4,
				text: "https://example.com/a?b=1",
			},
			{ start: 29, text: ". Bye" },
		]);
	});

	test("other protocols and markup stay text", () => {
		for (const text of [
			"javascript:alert(1)",
			"data:text/html,x",
			"<img src=x onerror=alert(1)>",
			"http://",
		]) {
			expect(splitLinks(text).some((part) => part.href)).toBe(false);
			expect(
				splitLinks(text)
					.map((part) => part.text)
					.join("")
			).toBe(text);
		}
	});

	test("an empty message has no parts", () => {
		expect(splitLinks("")).toEqual([]);
	});
});

describe("messages of two answers", () => {
	const first = message("a", "2026-01-01T10:00:00.000Z");
	const second = message("b", "2026-01-01T10:01:00.000Z");
	const third = message("c", "2026-01-01T10:02:00.000Z");

	test("each message is there once, the oldest first", () => {
		expect(mergeMessages([second, third], [first, second])).toEqual([
			first,
			second,
			third,
		]);
	});

	test("nothing new keeps the same list", () => {
		const known = [first, second];
		expect(mergeMessages(known, [second])).toBe(known);
	});
});

describe("messages the server's list does not hold yet", () => {
	const first = message("a", "2026-01-01T10:00:00.000Z", true);
	const second = message("b", "2026-01-01T10:01:00.000Z");
	const third = message("c", "2026-01-01T10:02:00.000Z", true);

	test("one that is in the list is not added again", () => {
		expect(
			notListed([first, third], { hasOlder: false, messages: [first, second] })
		).toEqual([third]);
	});

	test("one from before the first loaded message is on an older page", () => {
		expect(
			notListed([first, third], { hasOlder: true, messages: [second] })
		).toEqual([third]);
		expect(notListed([first], { hasOlder: true, messages: [] })).toEqual([
			first,
		]);
	});
});

describe("a fresh first page of conversations", () => {
	const older = row("old", "2026-01-01T00:00:00.000Z");
	const moved = row("moved", "2026-01-01T01:00:00.000Z");

	test("moves a conversation up and keeps the older pages", () => {
		const shown = {
			items: [row("top", "2026-01-02"), moved, older],
			nextBefore: null,
		};
		const again = row("moved", "2026-01-03", 1);
		const first = {
			items: [again, row("top", "2026-01-02")],
			nextBefore: "2026-01-02",
		};
		expect(mergeList(shown, first)).toEqual({
			items: [...first.items, older],
			nextBefore: null,
		});
	});

	test("a list that fits on one page is taken as it is", () => {
		const first = { items: [moved], nextBefore: null };
		expect(
			mergeList({ items: [moved, older], nextBefore: null }, first)
		).toEqual(first);
	});
});

describe("the time under messages", () => {
	const at = message("a", "2026-01-01T10:00:00.000Z");

	test("stands at the end of a run", () => {
		expect(endsRun(at, undefined)).toBe(true);
		expect(endsRun(at, message("b", "2026-01-01T10:01:00.000Z"))).toBe(false);
		expect(endsRun(at, message("b", "2026-01-01T10:01:00.000Z", true))).toBe(
			true
		);
		expect(endsRun(at, message("b", "2026-01-01T11:00:00.000Z"))).toBe(true);
	});
});

describe("addresses and errors", () => {
	test("the next page goes on from the last row", () => {
		expect(listApiPath("requests")).toBe(
			"/api/messages/conversations?box=requests"
		);
		expect(listApiPath("messages", "2026-01-01T10:00:00.000Z")).toBe(
			"/api/messages/conversations?box=messages&before=2026-01-01T10%3A00%3A00.000Z"
		);
	});

	test("says what is wrong, without the address of the request", () => {
		expect(messageError(new ApiError(429, "/x"), "Not sent.")).toContain(
			"Try again in a while"
		);
		expect(messageError(new ApiError(500, "/x"), "Not sent.")).toBe(
			"Not sent."
		);
		expect(messageError(new OfflineError("/x"), "Not sent.")).not.toBe(
			"Not sent."
		);
	});
});

describe("a message that was not sent", () => {
	test("says the reason of the API only for a refusal", () => {
		const reason = "You can't message this person right now.";
		for (const status of [403, 409]) {
			expect(sendProblem(new ApiError(status, "/x", { error: reason }))).toBe(
				reason
			);
		}
		expect(sendProblem(new ApiError(403, "/x"))).toBe("Not sent.");
		expect(
			sendProblem(new ApiError(500, "/x", { error: "Internal detail" }))
		).toBe("Not sent.");
	});

	test("is gone from the list once it turns out to have arrived", () => {
		const unsent = [
			{ body: "one", clientId: "1", problem: "Not sent." },
			{ body: "two", clientId: "2", problem: null },
		];
		const arrived = {
			...message("a", "2026-01-01T10:00:00.000Z", true),
			clientId: "1",
		};
		expect(stillUnsent(unsent, [arrived])).toEqual([unsent[1]]);
		expect(stillUnsent(unsent, [])).toEqual(unsent);
	});
});
