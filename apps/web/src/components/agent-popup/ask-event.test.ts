import { describe, expect, test } from "bun:test";
import { CHAT_QUESTION_MAX_LENGTH } from "@updatenight/types/agent";
import { ASK_MAX_LENGTH, onAsk, questionOf, requestAsk } from "./ask-event";

describe("a question for the chat", () => {
	test("is trimmed and capped", () => {
		expect(questionOf("  What is new?\n")).toBe("What is new?");
		expect(questionOf("x".repeat(ASK_MAX_LENGTH + 50))?.length).toBe(
			ASK_MAX_LENGTH
		);
		expect(questionOf("  ")).toBeNull();
		expect(questionOf({ text: "hi" })).toBeNull();
	});

	test("is never longer than the server takes", () => {
		expect(questionOf("x".repeat(5000))?.length).toBe(CHAT_QUESTION_MAX_LENGTH);
	});

	test("reaches the chat, which takes it", () => {
		const page = new EventTarget();
		const heard: string[] = [];
		const stop = onAsk((question) => heard.push(question), page);
		expect(requestAsk(" Who made this? ", page)).toBe(true);
		stop();
		expect(requestAsk("Anyone there?", page)).toBe(false);
		expect(heard).toEqual(["Who made this?"]);
	});

	test("stays with the asker when nobody can answer or nothing is asked", () => {
		const page = new EventTarget();
		expect(requestAsk("Hello?", page)).toBe(false);
		const stop = onAsk(() => undefined, page);
		expect(requestAsk("   ", page)).toBe(false);
		stop();
	});
});
