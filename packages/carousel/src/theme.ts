import type { CarouselFormat } from "./types";

// Sizes and colours shared by every slide. takumi reads oklch in styles, so
// the night sky and the 2026 accent use the same values as the site's CSS.
// The SVG art in ./art.ts is drawn by a renderer that does not, so it has
// its own hex colours.

export const WIDTH = 1080;

export const SIZES: Record<CarouselFormat, { height: number; width: number }> =
	{
		portrait: { width: WIDTH, height: 1350 },
		square: { width: WIDTH, height: 1080 },
	};

/** Space between the edge of a slide and its content. */
export const PAD: Record<CarouselFormat, number> = { portrait: 72, square: 60 };

/** The width text and pictures have between the side paddings. */
export function innerWidth(format: CarouselFormat): number {
	return WIDTH - PAD[format] * 2;
}

/** An oklch colour as a CSS string. */
export function oklch(l: number, c: number, h: number, alpha = 1): string {
	return alpha < 1
		? `oklch(${l} ${c} ${h} / ${alpha})`
		: `oklch(${l} ${c} ${h})`;
}

export const INK = {
	skyTop: oklch(0.15, 0.035, 268),
	skyMid: oklch(0.2, 0.055, 282),
	skyWarm: oklch(0.25, 0.08, 305),
	skyLow: oklch(0.14, 0.03, 262),
	paper: oklch(0.975, 0.012, 85),
	paperInk: oklch(0.2, 0.03, 275),
	paperSoft: oklch(0.2, 0.03, 275, 0.66),
	text: "#fff",
	textSoft: "rgba(255,255,255,0.78)",
	textQuiet: "rgba(255,255,255,0.56)",
	/** A fill that lifts a chip off the sky without a border. */
	lift: "rgba(255,255,255,0.11)",
} as const;

interface Stop {
	c: number;
	h: number;
	l: number;
}

/** The seven colours of the 2026 accent, in the order of the gradient. */
const ACCENT: Stop[] = [
	{ l: 0.831, c: 0.139, h: 72 },
	{ l: 0.699, c: 0.226, h: 351.9 },
	{ l: 0.674, c: 0.289, h: 320.6 },
	{ l: 0.649, c: 0.189, h: 276 },
	{ l: 0.878, c: 0.138, h: 202.9 },
	{ l: 0.896, c: 0.184, h: 152.9 },
	{ l: 0.938, c: 0.2, h: 122.8 },
];

/** The two accent colours of one slide. */
export interface Accent {
	/** The gradient for a fill with dark text on it. */
	fill: string;
	from: Stop;
	/** The gradient for words on the night sky. */
	text: string;
	to: Stop;
	/** One bright colour for small words and marks on the night sky. */
	tone: string;
}

const TEXT_LIGHTNESS = 0.84;

function bright(stop: Stop): string {
	return oklch(
		Math.max(stop.l, TEXT_LIGHTNESS),
		Math.min(stop.c, 0.17),
		stop.h
	);
}

function at(index: number): Stop {
	return ACCENT[
		((index % ACCENT.length) + ACCENT.length) % ACCENT.length
	] as Stop;
}

/**
 * The accent of one slide. On the site the accent is far wider than what it
 * paints, so only two of its colours show at once. A carousel does the same
 * across its slides: each one shows the next pair, so swiping moves along
 * the gradient, amber to pink on the first slide.
 */
export function accentFor(index: number): Accent {
	const from = at(index);
	const to = at(index + 1);
	return {
		from,
		to,
		fill: `linear-gradient(100deg in oklch, ${oklch(Math.max(from.l, 0.78), from.c, from.h)} 0%, ${oklch(Math.max(to.l, 0.78), to.c, to.h)} 100%)`,
		text: `linear-gradient(90deg in oklch, ${bright(from)} 0%, ${bright(to)} 100%)`,
		tone: bright(from),
	};
}

/** One of the seven accent hues per name, for a poster without a picture. */
export function hueFor(name: string): number {
	let hash = 0;
	for (const char of name) {
		hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 9973;
	}
	return at(hash).h;
}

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
