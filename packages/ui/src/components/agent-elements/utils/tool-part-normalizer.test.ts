import { describe, expect, test } from "bun:test";
import {
	normalizeAssistantToolParts,
	normalizeToolPart,
} from "./tool-part-normalizer";

describe("tool part normalizer", () => {
	test("parses JSON objects and arrays sent as text in input, output and result", () => {
		expect(
			normalizeToolPart({
				type: "tool-search",
				input: ' {"query":"mcp"} ',
				output: "[1,2]",
				result: '{"ok":true}',
			})
		).toEqual({
			type: "tool-search",
			input: { query: "mcp" },
			output: [1, 2],
			result: { ok: true },
		});
	});

	test("keeps plain text, JSON scalars, broken JSON and empty text as they are", () => {
		const part = {
			type: "tool-search",
			input: "find tools",
			output: "42",
			result: "{broken",
		};
		expect(normalizeToolPart(part)).toBe(part);
		const empty = { type: "tool-x", input: "   " };
		expect(normalizeToolPart(empty)).toBe(empty);
	});

	test("leaves parts that are not tool parts alone", () => {
		const text = { type: "text", text: '{"a":1}' };
		expect(normalizeToolPart(text)).toBe(text);
		expect(normalizeToolPart(null)).toBeNull();
		expect(normalizeToolPart("tool-x")).toBe("tool-x");
		const noType = { input: '{"a":1}' };
		expect(normalizeToolPart(noType)).toBe(noType);
	});

	test("does not change the part it was given", () => {
		const part = { type: "tool-x", input: '{"a":1}' };
		normalizeToolPart(part);
		expect(part.input).toBe('{"a":1}');
	});

	test("the list is the same array when nothing changed, a new one when a part did", () => {
		const parts = [
			{ type: "text", text: "hi" },
			{ type: "tool-x", input: {} },
		];
		expect(normalizeAssistantToolParts(parts)).toBe(parts);

		const withText = [parts[0], { type: "tool-x", input: '{"a":1}' }];
		const normalized = normalizeAssistantToolParts(withText);
		expect(normalized).not.toBe(withText);
		expect(normalized[0]).toBe(withText[0]);
		expect(normalized[1]).toEqual({ type: "tool-x", input: { a: 1 } });
	});
});
