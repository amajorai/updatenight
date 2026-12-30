import { describe, expect, test } from "bun:test";
import {
	clampText,
	cleanShareLine,
	LONG_DASHES,
	ownerShareText,
	SHARE_TEXT_MAX,
	shareText,
} from "./text";

describe("shareText", () => {
	test("an entry gets the name and its tagline", () => {
		expect(
			shareText({
				kind: "mcp",
				name: "Harbor MCP",
				tagline: "Query your databases from any agent.",
			})
		).toBe(
			"I just found Harbor MCP on Update Night: Query your databases from any agent."
		);
	});

	test("no tagline gives the plain line", () => {
		expect(shareText({ kind: "tool", name: "Fernwright" })).toBe(
			"I just found Fernwright on Update Night."
		);
	});

	test("long dashes in data become commas, so a post never carries one", () => {
		const [en, em] = [...LONG_DASHES];
		const text = shareText({
			kind: "skill",
			name: `Plan${em}Kit`,
			tagline: `Plans ${en} then\n builds`,
		});
		expect(text).toBe(
			"I just found Plan, Kit on Update Night: Plans, then builds."
		);
		expect([...text].some((c) => LONG_DASHES.includes(c))).toBe(false);
	});

	test("a long tagline is cut at a word and the whole post stays short", () => {
		const text = shareText({
			kind: "tool",
			name: "Fernwright",
			tagline: "word ".repeat(80),
		});
		expect(text.length).toBeLessThanOrEqual(SHARE_TEXT_MAX);
		expect(text.endsWith("word...")).toBe(true);
	});

	test("lists and stories do not get a tagline", () => {
		expect(shareText({ kind: "list", name: "MCP servers", tagline: "x" })).toBe(
			"MCP servers on Update Night."
		);
	});
});

describe("ownerShareText", () => {
	test("an owner announces the listing", () => {
		expect(
			ownerShareText({
				kind: "tool",
				name: "Fernwright",
				tagline: "Write docs",
			})
		).toBe("Fernwright is on Update Night: Write docs.");
	});

	test("a publisher gets one line for the whole catalog", () => {
		expect(ownerShareText({ kind: "publisher", name: "Acme" })).toBe(
			"Acme is on Update Night. Our tools, skills and MCP servers, all in one place."
		);
	});
});

describe("helpers", () => {
	test("clampText leaves short text alone and cuts long text at a word", () => {
		expect(clampText("short", 10)).toBe("short");
		expect(clampText("alpha beta gamma delta", 15)).toBe("alpha beta...");
	});

	test("clampText never leaves half of an emoji, which no link can hold", () => {
		const cut = clampText("🚀".repeat(20), 12);
		expect(cut).toBe(`${"🚀".repeat(4)}...`);
		expect(() => encodeURIComponent(cut)).not.toThrow();
	});

	test("cleanShareLine handles null and collapses spaces", () => {
		expect(cleanShareLine(null)).toBe("");
		expect(cleanShareLine("  a \t b  ")).toBe("a b");
	});
});
