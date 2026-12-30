import { describe, expect, it } from "bun:test";
import type { UIMessage } from "ai";
import { isAnswerPending, questionScrollTop } from "./message-list-utils";

const says = (role: "assistant" | "user", text: string): UIMessage => ({
	id: `${role}-${text}`,
	parts: [{ text, type: "text" }],
	role,
});

describe("waiting for the first words of an answer", () => {
	it("waits while the question is out, after an earlier answer too", () => {
		const asked = [says("user", "One")];
		expect(isAnswerPending(asked, true)).toBe(true);
		expect(
			isAnswerPending(
				[...asked, says("assistant", "Yes"), says("user", "Two")],
				true
			)
		).toBe(true);
	});

	it("ends with the first words", () => {
		const asked = says("user", "One");
		expect(isAnswerPending([asked, says("assistant", "")], true)).toBe(true);
		expect(isAnswerPending([asked, says("assistant", "Yes")], true)).toBe(
			false
		);
	});

	it("does not wait for an answer that was stopped or never came", () => {
		expect(isAnswerPending([says("user", "One")], false)).toBe(false);
		expect(isAnswerPending([], true)).toBe(false);
	});
});

describe("the scroll to a new question", () => {
	it("puts a short question near the top", () => {
		expect(questionScrollTop({ height: 60, room: 200, top: 500 })).toBe(488);
	});

	it("shows the end of a long question and room for the answer", () => {
		expect(questionScrollTop({ height: 300, room: 200, top: 500 })).toBe(720);
	});
});
