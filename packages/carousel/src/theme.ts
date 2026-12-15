import type { CarouselFormat } from "./types";

// The look of every slide: black, white and two greys, one margin, and three
// sizes of type. Nothing on a slide has colour: the pictures it is given (a
// tool's cover or logo, a story's picture or outlet logo) are drawn in greys.

export const WIDTH = 1080;

export const SIZES: Record<CarouselFormat, { height: number; width: number }> =
	{
		portrait: { width: WIDTH, height: 1350 },
		square: { width: WIDTH, height: 1080 },
	};

/** The space between the edge of a slide and its content, on every side. */
export const MARGIN = 72;

/** The width text and pictures have between the margins. */
export const INNER = WIDTH - MARGIN * 2;

export const INK = {
	/** The slide itself. */
	ground: "#0a0a0a",
	/** A picture's box while it has nothing to show. */
	panel: "#1a1a1a",
	/** Names, titles and the one line under them. */
	text: "#ffffff",
	/** Key points and longer text. */
	soft: "#a6a6a6",
	/** The slide's number and other small print. */
	quiet: "#757575",
} as const;

/**
 * The sizes of type. `small` is the top bar, a source and a link; `text` is
 * the line under a title and the points. The third size is the title, which
 * each slide fits to its words (see `fitHeading`).
 */
export const TYPE: Record<CarouselFormat, { small: number; text: number }> = {
	portrait: { small: 26, text: 36 },
	square: { small: 24, text: 32 },
};

/** The gaps between the parts of a slide, from the largest to the smallest. */
export const GAP: Record<
	CarouselFormat,
	{ block: number; part: number; tight: number }
> = {
	portrait: { block: 48, part: 28, tight: 18 },
	square: { block: 36, part: 22, tight: 14 },
};

const TRAILING_ZERO = /\.0$/;

/** 12400 as "12.4k", 980 as "980". */
export function compact(value: number): string {
	if (value >= 1_000_000) {
		return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1).replace(TRAILING_ZERO, "")}M`;
	}
	if (value >= 1000) {
		return `${(value / 1000).toFixed(value >= 100_000 ? 0 : 1).replace(TRAILING_ZERO, "")}k`;
	}
	return String(value);
}
