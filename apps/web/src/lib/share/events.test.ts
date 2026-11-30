import { describe, expect, test } from "bun:test";
import { isShareEvent, SHARE_EVENT_NETWORKS } from "./events";

describe("isShareEvent", () => {
	test("takes a listing, a slug and a known network", () => {
		expect(
			isShareEvent({ kind: "tool", slug: "fernwright", network: "x" })
		).toBe(true);
		expect(
			isShareEvent({ kind: "publisher", slug: "acme.dev", network: "copy" })
		).toBe(true);
		expect(SHARE_EVENT_NETWORKS).toContain("native");
	});

	test("refuses unknown kinds and networks, odd slugs and extra shapes", () => {
		expect(isShareEvent({ kind: "news", slug: "a", network: "x" })).toBe(false);
		expect(isShareEvent({ kind: "tool", slug: "a", network: "myspace" })).toBe(
			false
		);
		expect(isShareEvent({ kind: "tool", slug: "../a", network: "x" })).toBe(
			false
		);
		expect(isShareEvent({ kind: "tool", slug: "", network: "x" })).toBe(false);
		expect(
			isShareEvent({ kind: "tool", slug: "a".repeat(201), network: "x" })
		).toBe(false);
		expect(isShareEvent(null)).toBe(false);
		expect(isShareEvent("tool")).toBe(false);
	});
});
