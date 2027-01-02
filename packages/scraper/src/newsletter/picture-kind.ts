/**
 * Tells a drawn picture (a title card, a chart, a screenshot, a logo) from a
 * photo or a scene, by its pixels alone. News sites put stock photos and
 * stills of games on their stories, which say nothing about the story, and
 * many owners on GitHub have their face as their picture.
 *
 * Two numbers decide most. In a drawn picture most pixels are the same as the
 * ones beside them, and a few colours cover most of it. In a photo neither
 * is so; a portrait before a plain wall passes the first and fails the
 * second. The limits come from 120 pictures and 40 logos of the live site.
 */
import { inflateSync } from "node:zlib";

const PNG_HEADER = 8;
/** Length, name and checksum around the data of a chunk. */
const CHUNK_FRAME = 12;
/** Colour type of a PNG file -> bytes of one pixel at 8 bits. */
const CHANNELS: Record<number, number> = { 2: 3, 6: 4 };
/** A step between two pixels nobody sees. */
const SAME = 2;
const MAIN_COLOURS = 4;
/** Of 16 steps from dark to light: the least a mark is away from its ground. */
const FAR_STEPS = 5;
const CLEAR_ALPHA = 40;
const CLEAR = -1;

const LIMITS = {
	logo: { flat: 0.5, main: 0.7, mark: 0.02 },
	picture: { flat: 0.35, main: 0.5, mark: 0.01 },
} as const;

/** Widths the numbers above were read at. */
export const KIND_WIDTHS = { logo: 96, picture: 160 } as const;

interface Pixels {
	channels: number;
	data: Uint8Array;
	height: number;
	width: number;
}

/** The guess of a PNG filter for one byte from its left, upper and corner. */
function guess(filter: number, left: number, up: number, corner: number) {
	if (filter === 1) {
		return left;
	}
	if (filter === 2) {
		return up;
	}
	if (filter === 3) {
		return Math.floor((left + up) / 2);
	}
	if (filter !== 4) {
		return 0;
	}
	const toLeft = Math.abs(up - corner);
	const toUp = Math.abs(left - corner);
	const toCorner = Math.abs(left + up - 2 * corner);
	if (toLeft <= toUp && toLeft <= toCorner) {
		return left;
	}
	return toUp <= toCorner ? up : corner;
}

interface PngParts {
	/** 0 for a kind of PNG this does not read. */
	channels: number;
	height: number;
	packed: Buffer;
	width: number;
}

function pngParts(png: Uint8Array): PngParts {
	const file = Buffer.from(png);
	const parts: Buffer[] = [];
	let width = 0;
	let height = 0;
	let channels = 0;
	let at = PNG_HEADER;
	while (at + CHUNK_FRAME <= file.length) {
		const size = file.readUInt32BE(at);
		const name = file.toString("latin1", at + 4, at + 8);
		const data = file.subarray(at + 8, at + 8 + size);
		if (name === "IHDR") {
			width = data.readUInt32BE(0);
			height = data.readUInt32BE(4);
			const plain = data[8] === 8 && data[12] === 0;
			channels = plain ? (CHANNELS[data[9] ?? 0] ?? 0) : 0;
		} else if (name === "IDAT") {
			parts.push(data);
		}
		at += CHUNK_FRAME + size;
	}
	return { channels, height, packed: Buffer.concat(parts), width };
}

/** The pixels of a small PNG that Bun.Image wrote; undefined for others. */
export function pngPixels(png: Uint8Array): Pixels | undefined {
	const { channels, height, packed, width } = pngParts(png);
	if (!(channels && width && height)) {
		return;
	}
	const row = width * channels;
	const lines = inflateSync(packed, { maxOutputLength: (row + 1) * height });
	const data = new Uint8Array(row * height);
	// The value at a place, 0 past the left or upper edge.
	const at = (x: number, y: number) =>
		x >= 0 && y >= 0 ? (data[y * row + x] ?? 0) : 0;
	for (let y = 0; y < height; y++) {
		const line = y * (row + 1);
		const filter = lines[line] ?? 0;
		for (let x = 0; x < row; x++) {
			const left = x - channels;
			const near = guess(filter, at(left, y), at(x, y - 1), at(left, y - 1));
			// A Uint8Array keeps the lowest 8 bits, as the format asks.
			data[y * row + x] = (lines[line + 1 + x] ?? 0) + near;
		}
	}
	return { channels, data, height, width };
}

/** The colour of a pixel in 4096 steps, or CLEAR where nothing is drawn. */
function colourAt({ channels, data }: Pixels, at: number): number {
	if (channels === 4 && (data[at + 3] ?? 0) < CLEAR_ALPHA) {
		return CLEAR;
	}
	const step = (offset: number) => Math.floor((data[at + offset] ?? 0) / 16);
	return step(0) * 256 + step(1) * 16 + step(2);
}

function isSame({ data }: Pixels, one: number, other: number): boolean {
	return [0, 1, 2].every(
		(part) =>
			Math.abs((data[one + part] ?? 0) - (data[other + part] ?? 0)) <= SAME
	);
}

/** Whether a colour stands out from another one, so a mark is seen on it. */
function standsOut(one: number, other: number): boolean {
	if (one === CLEAR || other === CLEAR) {
		return one !== other;
	}
	return [256, 16, 1].some(
		(unit) =>
			Math.abs(
				(Math.floor(one / unit) % 16) - (Math.floor(other / unit) % 16)
			) >= FAR_STEPS
	);
}

/**
 * The share of flat pixels, of the four main colours, and of the mark: what
 * stands out from the most used colour. A night scene has next to no mark.
 */
export function pictureShares(pixels: Pixels): {
	flat: number;
	main: number;
	mark: number;
} {
	const { channels, height, width } = pixels;
	const row = width * channels;
	const counts = new Map<number, number>();
	let flat = 0;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const at = y * row + x * channels;
			const colour = colourAt(pixels, at);
			counts.set(colour, (counts.get(colour) ?? 0) + 1);
			if (
				x > 0 &&
				y > 0 &&
				(colour === CLEAR ||
					(isSame(pixels, at, at - channels) && isSame(pixels, at, at - row)))
			) {
				flat++;
			}
		}
	}
	const sorted = [...counts].sort(([, a], [, b]) => b - a);
	const ground = sorted[0]?.[0] ?? CLEAR;
	const total = (part: [number, number][]) =>
		part.reduce((sum, [, count]) => sum + count, 0);
	return {
		flat: flat / Math.max(1, (width - 1) * (height - 1)),
		main: total(sorted.slice(0, MAIN_COLOURS)) / (width * height),
		mark:
			total(sorted.filter(([colour]) => standsOut(colour, ground))) /
			(width * height),
	};
}

/** Whether a small PNG shows something drawn. One it cannot read does not. */
export function isDrawn(png: Uint8Array, use: keyof typeof LIMITS): boolean {
	const pixels = pngPixels(png);
	if (!pixels) {
		return false;
	}
	const { flat, main, mark } = pictureShares(pixels);
	const limits = LIMITS[use];
	return flat >= limits.flat && main >= limits.main && mark >= limits.mark;
}

/** Whether nothing is drawn in a corner of a small PNG. */
export function hasClearCorners(png: Uint8Array): boolean {
	const pixels = pngPixels(png);
	if (!pixels) {
		return true;
	}
	const { channels, height, width } = pixels;
	const last = width * height - 1;
	return [0, width - 1, last - width + 1, last].some(
		(place) => colourAt(pixels, place * channels) === CLEAR
	);
}
