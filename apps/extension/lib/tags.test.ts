import { describe, expect, it } from "bun:test";
import { addTags, cleanTag, hasSeveralTags, MAX_TAGS, TAG_LENGTH } from "./tags";

describe("tags of a save", () => {
	it("cleans one tag", () => {
		expect(cleanTag("  ##AI Agents ")).toBe("ai agents");
		expect(cleanTag("x".repeat(80))).toHaveLength(TAG_LENGTH);
		expect(cleanTag(" # ")).toBe("");
	});

	it("reads pasted tags one by one, without doubles", () => {
		expect(addTags(["ai"], "AI, #agents,,coding\nbooks")).toEqual(["ai", "agents", "coding", "books"]);
		expect(addTags(["ai"], "")).toEqual(["ai"]);
	});

	it("stops at the most a save takes", () => {
		const many = Array.from({ length: 20 }, (_, i) => `t${i}`).join(",");
		expect(addTags([], many)).toHaveLength(MAX_TAGS);
	});

	it("tells one pasted tag from several", () => {
		expect(hasSeveralTags("ai agents\n")).toBe(false);
		expect(hasSeveralTags("ai, agents")).toBe(true);
	});
});
