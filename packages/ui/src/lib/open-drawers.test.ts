import { describe, expect, test } from "bun:test";
import {
	anyDrawerShown,
	drawerShown,
	onDrawersChange,
	toastsGoOnTop,
} from "./open-drawers";

describe("open phone drawers", () => {
	test("a second drawer over the first keeps the count", () => {
		let told = 0;
		const stop = onDrawersChange(() => {
			told += 1;
		});
		const first = drawerShown();
		const second = drawerShown();
		first();
		expect(anyDrawerShown()).toBe(true);
		second();
		second();
		expect(anyDrawerShown()).toBe(false);
		expect(told).toBe(4);
		stop();
		drawerShown()();
		expect(told).toBe(4);
	});
});

describe("where toasts show", () => {
	test("at the bottom without a drawer", () => {
		expect(toastsGoOnTop(false, false, 0)).toBe(false);
		expect(toastsGoOnTop(false, false, 2)).toBe(false);
	});

	test("at the top while a drawer is open", () => {
		expect(toastsGoOnTop(true, false, 0)).toBe(true);
		expect(toastsGoOnTop(true, false, 1)).toBe(true);
	});

	test("a toast that outlives its drawer stays where it is", () => {
		expect(toastsGoOnTop(false, true, 1)).toBe(true);
		expect(toastsGoOnTop(false, true, 0)).toBe(false);
	});
});
