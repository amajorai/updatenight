import { describe, expect, it } from "bun:test";
import { handlesLeftBehind } from "./earlier-handles.ts";

describe("handlesLeftBehind", () => {
	it("has none for a first profile", () => {
		expect(handlesLeftBehind(null, "ada")).toEqual([]);
	});

	it("adds the handle that is left, once", () => {
		const before = { earlierHandles: ["ada", "ada-l"], handle: "ada" };
		expect(handlesLeftBehind(before, "ada-builds")).toEqual(["ada-l", "ada"]);
	});

	it("changes nothing when the handle stays", () => {
		const before = { earlierHandles: ["ada-l"], handle: "ada" };
		expect(handlesLeftBehind(before, "ada")).toEqual(["ada-l"]);
	});

	it("drops a handle the person takes back", () => {
		const before = { earlierHandles: ["ada"], handle: "ada-l" };
		expect(handlesLeftBehind(before, "ada")).toEqual(["ada-l"]);
	});

	it("reads a profile from before this list", () => {
		const before = { handle: "ada" } as Parameters<typeof handlesLeftBehind>[0];
		expect(handlesLeftBehind(before, "ada-l")).toEqual(["ada"]);
	});

	it("keeps the newest ten", () => {
		const earlierHandles = Array.from({ length: 10 }, (_, at) => `old-${at}`);
		const kept = handlesLeftBehind({ earlierHandles, handle: "ada" }, "new");
		expect(kept).toHaveLength(10);
		expect(kept[0]).toBe("old-1");
		expect(kept.at(-1)).toBe("ada");
	});
});
