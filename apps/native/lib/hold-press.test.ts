import { describe, expect, it } from "bun:test";
import { createPressWatch } from "./hold-press";

describe("a finger on the heart", () => {
	it("presses when it stays in place, and shakes a little", () => {
		const watch = createPressWatch();
		watch.start({ x: 100, y: 200 });
		watch.move({ x: 106, y: 208 });
		expect(watch.end({ x: 104, y: 203 })).toBe(true);
	});

	it("does nothing after it moved, also when it came back", () => {
		const watch = createPressWatch();
		watch.start({ x: 100, y: 200 });
		watch.move({ x: 100, y: 211 });
		expect(watch.end({ x: 100, y: 200 })).toBe(false);
		watch.start({ x: 100, y: 200 });
		expect(watch.end({ x: 120, y: 200 })).toBe(false);
	});

	it("starts again with every touch", () => {
		const watch = createPressWatch();
		watch.start({ x: 0, y: 0 });
		watch.move({ x: 50, y: 0 });
		watch.start({ x: 50, y: 0 });
		expect(watch.end({ x: 50, y: 0 })).toBe(true);
	});

	it("always counts a press without a place, as a screen reader sends", () => {
		const nowhere = { x: Number.NaN, y: Number.NaN };
		const watch = createPressWatch();
		expect(watch.end(nowhere)).toBe(true);
		// The list took the finger before, so that touch never ended here.
		watch.start({ x: 0, y: 0 });
		watch.move({ x: 0, y: 40 });
		expect(watch.end(nowhere)).toBe(true);
	});
});
