import { describe, expect, it } from "bun:test";
import type { BannerLayout } from "./look";
import {
	bottomPad,
	DATE,
	headlineFit,
	PAD_TOP,
	ROW,
	SIDE_GAP,
	SIDE_TILE,
	WORDS_END,
} from "./room";
import { BANNER_SIZE } from "./types";

/** The logo and name of the site: 27 px letters on a line of 1.3. */
const BRAND_END = PAD_TOP + 36;
const LENGTHS = Array.from({ length: 121 }, (_, index) => index + 1);

/** Top and end of the words, at the most lines a headline of a length gets. */
function wordsOf(layout: BannerLayout, length: number, sideTiles: boolean) {
	const { lines, size } = headlineFit(layout, "a".repeat(length));
	const words = DATE.size * DATE.line + DATE.gap + lines * size;
	const end = BANNER_SIZE.height - bottomPad(layout, sideTiles);
	if (layout === "below") {
		const gap = (end - ROW.height - BRAND_END - words) / 2;
		return { end: BRAND_END + gap + words, gap, top: BRAND_END + gap };
	}
	const under = sideTiles ? SIDE_GAP + SIDE_TILE.size : 0;
	const gap = (end - BRAND_END - words - under) / 2;
	return { end: end - gap - under, gap, top: BRAND_END + gap };
}

describe("the room of the words", () => {
	it("ends above the horizon and under the brand in every layout", () => {
		expect(WORDS_END).toBe(520);
		for (const layout of ["below", "left", "plain", "right"] as const) {
			for (const sideTiles of [false, true]) {
				for (const length of LENGTHS) {
					const { end, gap } = wordsOf(layout, length, sideTiles);
					expect(end).toBeLessThanOrEqual(WORDS_END);
					expect(gap).toBeGreaterThanOrEqual(18);
				}
			}
		}
	});

	it("gives the longest headline lines enough to be read whole", () => {
		const long = "a".repeat(121);
		expect(headlineFit("right", long)).toMatchObject({ lines: 5, size: 52 });
		expect(headlineFit("plain", long)).toMatchObject({ lines: 4, size: 66 });
		expect(headlineFit("below", long)).toMatchObject({ lines: 3, size: 64 });
	});
});
