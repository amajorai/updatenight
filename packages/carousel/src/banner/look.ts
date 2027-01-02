// What makes two banners differ: the colour, the order of the picture and the
// sky all follow from the issue, so the same issue always draws the same one.

import { ACCENT_HUES } from "../night/theme";
import { isImageData } from "../picture";
import type { BannerInput, BannerTile } from "./types";

/** Where the pictures or logos stand, or that there are none. */
export type BannerLayout = "below" | "left" | "plain" | "right";

const LAYOUTS = ["right", "below", "left"] as const;
/** Steps through the colours so the next issue is far from this one. */
const HUE_STEP = 3;
/** The random of the art needs a seed from 1 up to this prime. */
const SEED_LIMIT = 2_147_483_646;
const MAX_HEADLINE = 120;
const MIN_TILES = 2;
const MAX_TILES = 5;
/** Fewer logos than this leave a hole in the row under the headline. */
const ROW_TILES = 4;
/** The fonts of a banner hold no emoji, which would be drawn as empty boxes. */
const EMOJI =
	/(?![©®™])\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u{fe0f}|\u{200d}|\u{20e3}/gu;
const LAST_WORD = /\s+\S*$/;
const END_MARKS = /[\s,;:.-]+$/;

export interface BannerLook {
	hue: number;
	layout: BannerLayout;
	/** A number for the stars, the city and the tilts. */
	seed: number;
}

export function seedOf(text: string): number {
	let hash = 7;
	for (const char of text) {
		hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % SEED_LIMIT;
	}
	return hash + 1;
}

/** The place of a number in a row that goes round, also below zero. */
function place(value: number, length: number): number {
	return ((value % length) + length) % length;
}

/** The logos to draw. One alone is left out, and never a letter for one. */
export function bannerTiles(tiles: readonly BannerTile[]): BannerTile[] {
	const real = tiles.filter((tile) => isImageData(tile.logo));
	return real.length < MIN_TILES ? [] : real.slice(0, MAX_TILES);
}

/** Whether the row under the headline is full enough to look meant. */
function fillsRow(pictures: number, tiles: number): boolean {
	return pictures > 0 ? pictures + tiles >= MIN_TILES + 1 : tiles >= ROW_TILES;
}

export function bannerLook(
	input: Pick<BannerInput, "pictures" | "seed" | "take" | "tiles" | "turn">
): BannerLook {
	const nr = input.turn + input.take;
	const pictures = input.pictures.filter(isImageData).length;
	const tiles = bannerTiles(input.tiles).length;
	const seed = seedOf(`${input.seed} ${input.take}`);
	let layout: BannerLayout = LAYOUTS[place(nr, LAYOUTS.length)] ?? "right";
	if (pictures + tiles === 0) {
		layout = "plain";
	} else if (layout === "below" && !fillsRow(pictures, tiles)) {
		layout = seed % 2 === 0 ? "right" : "left";
	}
	return {
		hue:
			ACCENT_HUES[
				place(input.turn * HUE_STEP + input.take, ACCENT_HUES.length)
			] ?? 276,
		layout,
		seed,
	};
}

/** A headline that fits: a very long one ends at a whole word. */
export function bannerHeadline(text: string): string {
	const clean = text.replace(EMOJI, "").replace(/\s+/g, " ").trim();
	if (clean.length <= MAX_HEADLINE) {
		return clean;
	}
	const cut = clean.slice(0, MAX_HEADLINE).replace(LAST_WORD, "");
	return `${cut.replace(END_MARKS, "")}…`;
}
