// The heights of a banner. Its words end at y 520, above the horizon of the
// sky; only pictures and logos may stand in front of the hills. Every headline
// gets a size and a number of lines that fit the room its layout has.

import { HORIZON } from "../night/sky-version";
import { fitTitle } from "../night/theme";
import type { BannerLayout } from "./look";
import { BANNER_SIZE } from "./types";

export const PAD_X = 60;
export const PAD_TOP = 44;
export const INNER = BANNER_SIZE.width - 2 * PAD_X;
/** No words go below this. */
export const WORDS_END = BANNER_SIZE.height - HORIZON - 10;

/** The line with the day, and the gap to the headline under it. */
export const DATE = { gap: 14, line: 1.1, size: 42 } as const;
/** The logos under the words, beside a picture. */
export const SIDE_TILE = { gap: 18, size: 80 } as const;
/** From the headline to those logos. */
export const SIDE_GAP = 28;
/** The row under the headline. It stands on the horizon. */
export const ROW = { gap: 24, height: 200, most: 184, photo: 356 } as const;

const ROW_BOTTOM = 34;
const SIDE_TILE_BOTTOM = 40;

interface HeadlineRoom {
	/** The size of a headline longer than every step. */
	longest: number;
	/** The most height the headline may take. */
	room: number;
	/** Steps of [letters, font size]. */
	steps: [number, number][];
	width: number;
}

const BESIDE: HeadlineRoom = {
	longest: 52,
	room: 300,
	steps: [
		[36, 84],
		[58, 74],
		[76, 66],
		[100, 60],
	],
	width: 540,
};

const ROOMS: Record<BannerLayout, HeadlineRoom> = {
	below: {
		longest: 64,
		room: 200,
		steps: [
			[50, 92],
			[70, 78],
		],
		width: INNER,
	},
	left: BESIDE,
	plain: {
		longest: 66,
		room: 300,
		steps: [
			[58, 84],
			[84, 74],
		],
		width: 780,
	},
	right: BESIDE,
};

export interface HeadlineFit {
	/** The most lines; what is longer ends in three dots. */
	lines: number;
	size: number;
	width: number;
}

/** How to set a headline so it never leaves the room of its layout. */
export function headlineFit(
	layout: BannerLayout,
	headline: string
): HeadlineFit {
	const { longest, room, steps, width } = ROOMS[layout];
	const size = fitTitle(headline, steps, longest);
	return { lines: Math.floor(room / size), size, width };
}

/** The free edge under the lowest piece: logos may go lower than words. */
export function bottomPad(layout: BannerLayout, sideTiles: boolean): number {
	if (layout === "below") {
		return ROW_BOTTOM;
	}
	return sideTiles ? SIDE_TILE_BOTTOM : BANNER_SIZE.height - WORDS_END;
}
