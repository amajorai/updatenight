import { expect, test } from "bun:test";
import { HOLD_SLIP, staysPut } from "./use-hold";

test("a finger may shake, a scroll ends the hold", () => {
	const from = { x: 100, y: 100 };
	expect(staysPut(from, from)).toBe(true);
	expect(staysPut(from, { x: 100, y: 100 + HOLD_SLIP })).toBe(true);
	expect(staysPut(from, { x: 100, y: 100 - HOLD_SLIP - 1 })).toBe(false);
	expect(staysPut(from, { x: 108, y: 108 })).toBe(false);
});
