import { describe, expect, test } from "bun:test";
import { compareText, MAX_WORD_PAIRS, type TextPart } from "./text-diff";

const joined = (parts: TextPart[], leaveOut: TextPart["kind"]) =>
	parts
		.filter(({ kind }) => kind !== leaveOut)
		.map(({ text }) => text)
		.join("");

const beforeOf = (parts: TextPart[]) => joined(parts, "added");
const afterOf = (parts: TextPart[]) => joined(parts, "removed");

describe("what changed between two texts", () => {
	test("marks the words that are new and the ones that went", () => {
		expect(
			compareText("Shipped the old page.", "Shipped the new page.")
		).toEqual([
			{ kind: "same", text: "Shipped the " },
			{ kind: "removed", text: "old" },
			{ kind: "added", text: "new" },
			{ kind: "same", text: " page." },
		]);
	});

	test("shows words changed next to each other as one change", () => {
		expect(compareText("one two three four", "one 2 3 four")).toEqual([
			{ kind: "same", text: "one " },
			{ kind: "removed", text: "two three" },
			{ kind: "added", text: "2 3" },
			{ kind: "same", text: " four" },
		]);
	});

	test("marks nothing for the same text, or for no text", () => {
		expect(compareText("Same", "Same")).toEqual([
			{ kind: "same", text: "Same" },
		]);
		expect(compareText("", "")).toEqual([]);
		expect(compareText("", "New")).toEqual([{ kind: "added", text: "New" }]);
		expect(compareText("Old", "")).toEqual([{ kind: "removed", text: "Old" }]);
	});

	test("keeps an emoji of several parts and an accent whole", () => {
		const parts = compareText("Hi 👩‍💻 cafe\u0301", "Hi 👨‍👩‍👧 cafe");
		expect(parts).toContainEqual({ kind: "removed", text: "👩‍💻 cafe\u0301" });
		expect(parts).toContainEqual({ kind: "added", text: "👨‍👩‍👧 cafe" });
	});

	test("compares a script without spaces by character", () => {
		expect(compareText("今日は晴れ", "明日は晴れ")).toEqual([
			{ kind: "removed", text: "今" },
			{ kind: "added", text: "明" },
			{ kind: "same", text: "日は晴れ" },
		]);
	});

	test("always gives back both texts, whatever they are", () => {
		const texts = [
			"",
			"a b c\n\nd  e",
			"a c b\nd e ",
			"#tag @name https://example.test/a?b=c",
			"<b>bold</b> & more",
			"x\ty\r\nz \ud83d",
		];
		for (const before of texts) {
			for (const after of texts) {
				const parts = compareText(before, after);
				expect(beforeOf(parts)).toBe(before);
				expect(afterOf(parts)).toBe(after);
			}
		}
	});
});

describe("very long texts", () => {
	const words = (name: string, count: number) =>
		Array.from({ length: count }, (_, index) => `${name}${index}`).join(" ");

	test("that share nothing end at once, as one block each", () => {
		const before = words("a", 100_000);
		const after = words("b", 100_000);
		const start = performance.now();
		const parts = compareText(before, after);
		expect(performance.now() - start).toBeLessThan(2000);
		expect(parts).toEqual([
			{ kind: "removed", text: before },
			{ kind: "added", text: after },
		]);
	});

	test("compare word by word up to the limit, and still end quickly", () => {
		// Words and the spaces between them count; the spaces are shared.
		const count = Math.floor(Math.sqrt(MAX_WORD_PAIRS) / 2);
		const before = words("a", count);
		const after = words("b", count);
		const start = performance.now();
		const parts = compareText(before, after);
		expect(performance.now() - start).toBeLessThan(2000);
		expect(beforeOf(parts)).toBe(before);
		expect(afterOf(parts)).toBe(after);
	});

	test("with one changed word in the middle show just that word", () => {
		const long = words("a", 50_000);
		const parts = compareText(`${long} old ${long}`, `${long} new ${long}`);
		expect(parts.slice(1, 3)).toEqual([
			{ kind: "removed", text: "old" },
			{ kind: "added", text: "new" },
		]);
	});

	test("of one repeated character do not hang", () => {
		const start = performance.now();
		compareText("!".repeat(200_000), "?".repeat(200_000));
		compareText("a".repeat(200_000), " ".repeat(200_000));
		expect(performance.now() - start).toBeLessThan(2000);
	});
});
