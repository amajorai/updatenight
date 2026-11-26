import { describe, expect, test } from "bun:test";
import {
	parseBrowserUrl,
	terminalBlock,
	terminalJson,
	terminalText,
} from "./security.ts";

const ESCAPE = "\u001b";
const BELL = "\u0007";
const DELETE = "\u007f";
const SINGLE_CHARACTER_CSI = "\u009b";

describe("terminal text", () => {
	test("removes every control character from one-line values", () => {
		expect(
			terminalText(
				`hello${ESCAPE}[31m${BELL}\r${SINGLE_CHARACTER_CSI}${DELETE}世界\n\t!`,
			),
		).toBe("hello[31m世界!");
		expect(terminalText("Plain text stays as it is: 世界 · é")).toBe(
			"Plain text stays as it is: 世界 · é",
		);
	});

	test("keeps line feeds and tabs in multi-line values only", () => {
		expect(
			terminalBlock(
				`first\r\nsecond\rthird\n\tfourth${ESCAPE}]0;title${BELL}${SINGLE_CHARACTER_CSI}2J`,
			),
		).toBe("first\nsecond\nthird\n\tfourth]0;title2J");
	});

	test("escapes controls in JSON instead of dropping them", () => {
		const value = {
			name: `a${ESCAPE}b${SINGLE_CHARACTER_CSI}c${DELETE}d`,
			lines: "one\ntwo",
		};
		const output = terminalJson(value);

		expect(output).toContain('"a\\u001bb\\u009bc\\u007fd"');
		expect(output).not.toContain(ESCAPE);
		expect(output).not.toContain(SINGLE_CHARACTER_CSI);
		expect(output).not.toContain(DELETE);
		expect(JSON.parse(output)).toEqual(value);
		expect(terminalJson({ ok: true })).toBe(
			JSON.stringify({ ok: true }, null, 2),
		);
	});
});

describe("browser links", () => {
	test("accepts HTTPS links and HTTP links to this machine", () => {
		expect(parseBrowserUrl("https://example.com/a?x=%22%26").href).toBe(
			"https://example.com/a?x=%22%26",
		);
		expect(parseBrowserUrl("http://localhost:3000/verify").href).toBe(
			"http://localhost:3000/verify",
		);
		expect(parseBrowserUrl("http://127.0.0.1:3000/").hostname).toBe(
			"127.0.0.1",
		);
		expect(parseBrowserUrl("http://[::1]:3000/").hostname).toBe("[::1]");
	});

	test("rejects other schemes, credentials, and control characters", () => {
		for (const target of [
			"file:///tmp/x",
			"javascript:alert(1)",
			"http://example.com/",
			"ftp://example.com/",
		]) {
			expect(() => parseBrowserUrl(target)).toThrow(
				"Only HTTPS links and localhost HTTP links can be opened.",
			);
		}
		expect(() => parseBrowserUrl("https://user:pass@example.com")).toThrow(
			"cannot contain credentials",
		);
		expect(() => parseBrowserUrl("https://user@example.com")).toThrow(
			"cannot contain credentials",
		);
		expect(() => parseBrowserUrl("https://example.com/\n")).toThrow(
			"cannot contain control characters",
		);
		expect(() => parseBrowserUrl(`https://example.com/${ESCAPE}[2J`)).toThrow(
			"cannot contain control characters",
		);
		expect(() => parseBrowserUrl("not a link")).toThrow(
			"must be absolute URLs",
		);
	});
});
