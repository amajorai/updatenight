import { describe, expect, test } from "bun:test";
import { insertText } from "./insert-text";

describe("insertText", () => {
	test("puts the piece at the cursor and the cursor after it", () => {
		expect(insertText("good job", { end: 4, start: 4 }, "🔥", 20)).toEqual({
			cursor: 6,
			text: "good🔥 job",
		});
	});

	test("takes the place of what is selected", () => {
		expect(insertText("so good", { end: 7, start: 3 }, "👍", 20)?.text).toBe(
			"so 👍"
		);
	});

	test("never cuts a piece that does not fit", () => {
		expect(insertText("full", { end: 4, start: 4 }, "🔥", 5)).toBeNull();
		expect(insertText("full", { end: 4, start: 4 }, "🔥", 6)?.text).toBe(
			"full🔥"
		);
	});
});
