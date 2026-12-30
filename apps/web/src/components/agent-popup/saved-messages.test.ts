import { expect, test } from "bun:test";
import type { UIMessage } from "ai";
import { withSavedMessages } from "./saved-messages";

const turns = (...ids: string[]): UIMessage[] =>
	ids.map((id) => ({ id, parts: [], role: "user" }));

test("shows what was said in another tab", () => {
	const shown = turns("a", "b");
	const saved = turns("a", "b", "c", "d");
	expect(withSavedMessages(shown, shown, saved)).toBe(saved);
});

test("keeps a question that was sent while the saved chat loaded", () => {
	const before = turns("a", "b");
	const current = turns("a", "b", "new question");
	expect(withSavedMessages(current, before, turns("a", "b"))).toBe(current);
});

test("changes nothing when nothing was said meanwhile", () => {
	const shown = turns("a", "b");
	expect(withSavedMessages(shown, shown, turns("a", "b"))).toBe(shown);
});
