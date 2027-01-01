import { describe, expect, test } from "bun:test";
import { touchMoves } from "./drawer-touch";

const AT_TOP = { onHeader: false, scrolled: false };

describe("who moves when a finger goes down on the phone drawer", () => {
	test("at half height the drawer does, not the content", () => {
		expect(touchMoves({ ...AT_TOP, full: false })).toBe("drawer");
	});

	test("at full height the content scrolls, and a pull down at its top moves the drawer", () => {
		expect(touchMoves({ ...AT_TOP, full: true })).toBe("either");
	});

	test("in the middle of a list the content scrolls at both heights", () => {
		for (const full of [false, true]) {
			expect(touchMoves({ full, onHeader: false, scrolled: true })).toBe(
				"scroll"
			);
		}
	});

	test("the handle and the header always move the drawer", () => {
		for (const scrolled of [false, true]) {
			expect(touchMoves({ full: true, onHeader: true, scrolled })).toBe(
				"drawer"
			);
		}
	});
});
