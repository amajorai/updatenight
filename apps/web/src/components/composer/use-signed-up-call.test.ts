import { describe, expect, test } from "bun:test";
import type { DockPlace } from "./composer-model";
import { isForDock } from "./use-signed-up-call";

const FEED: DockPlace = { kind: "feed" };
const TOOL: DockPlace = {
	id: "65f0c0ffee00000000000001",
	itemType: "entry",
	kind: "item",
	label: "Decepticon",
};

describe("isForDock", () => {
	test("a post opens the feed's dock, a reply the one of a thread", () => {
		expect(isForDock(FEED, { do: "post" })).toBe(true);
		expect(isForDock(TOOL, { do: "post" })).toBe(false);
		expect(isForDock(TOOL, { do: "reply", to: null })).toBe(true);
		expect(isForDock(FEED, { do: "reply", to: null })).toBe(false);
	});

	test("what was being written opens where it was, a message in neither", () => {
		for (const place of [FEED, TOOL]) {
			expect(isForDock(place, { do: "write" })).toBe(true);
			expect(isForDock(place, { do: "message", handle: "ada" })).toBe(false);
		}
	});
});
