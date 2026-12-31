import { describe, expect, it } from "bun:test";
import {
	BAR,
	DOT,
	DOT_TARGET,
	dotGap,
	dotLayout,
	ROOMY_DOTS_MAX,
} from "./step-dots";

describe("dotLayout", () => {
	it("keeps the dots 8 px and leaves each one 24 px to touch", () => {
		const dots = dotLayout(5, 2);
		for (const [i, [left, right]] of dots.entries()) {
			expect(right - left).toBe(i === 2 ? BAR : DOT);
			expect(right - left + dotGap(5)).toBeGreaterThanOrEqual(DOT_TARGET);
			const next = dots[i + 1];
			if (next) {
				expect(next[0] - right).toBe(dotGap(5));
			}
		}
	});

	it("fits the longest roomy row on a 320 px phone", () => {
		const width = dotLayout(ROOMY_DOTS_MAX, 0).at(-1)?.[1] ?? 0;
		// The pill's own room, the space after it and the play button.
		expect(width + 28 + 8 + 36).toBeLessThanOrEqual(320 - 2 * 16);
	});

	it("keeps a long row as narrow as it was", () => {
		expect(dotGap(ROOMY_DOTS_MAX + 1)).toBe(8);
	});
});
