import {
	bigEndian,
	type CleanPicture,
	joinBytes,
	lettersAt,
	littleEndian,
} from "./byte-reader.ts";

/*
 * PNG, GIF and WebP rebuilt from only the parts that draw them: notes about
 * the camera, the place or the program, comments and anything after the end
 * of the picture are left out. Each answers null for a file that is not
 * whole. JPEG has its own file, clean-jpeg.ts.
 */

const PNG_HEADER = 8;
/** Chunks that draw the picture, its colours or its frames. */
const PNG_KEPT = new Set(
	"IHDR PLTE IDAT IEND tRNS gAMA cHRM sRGB iCCP cICP mDCV cLLI sBIT bKGD pHYs acTL fcTL fdAT".split(
		" "
	)
);

export function cleanPng(bytes: Uint8Array): CleanPicture | null {
	if (bigEndian(bytes, 8, 4) !== 13 || lettersAt(bytes, 12, 4) !== "IHDR") {
		return null;
	}
	const parts = [bytes.subarray(0, PNG_HEADER)];
	let pictured = false;
	let at = PNG_HEADER;
	while (at + 12 <= bytes.length) {
		const name = lettersAt(bytes, at + 4, 4);
		const end = at + 12 + bigEndian(bytes, at, 4);
		if (end > bytes.length) {
			return null;
		}
		if (PNG_KEPT.has(name)) {
			parts.push(bytes.subarray(at, end));
		}
		pictured ||= name === "IDAT";
		if (name === "IEND") {
			return pictured
				? {
						bytes: joinBytes(parts),
						height: bigEndian(bytes, 20, 4),
						width: bigEndian(bytes, 16, 4),
					}
				: null;
		}
		at = end;
	}
	return null;
}

const GIF_HEADER = 13;
const GIF_IMAGE = 0x2c;
const GIF_EXTENSION = 0x21;
const GIF_END = 0x3b;
/** How long a frame shows and what of it is see-through. */
const GIF_FRAME_CONTROL = 0xf9;
const GIF_APPLICATION = 0xff;
/** The two names under which programs say how often a GIF repeats. */
const GIF_LOOPS = ["NETSCAPE2.0", "ANIMEXTS1.0"];

/** The bytes of a colour table, from the flags that announce it. */
const gifColours = (flags: number) =>
	flags >= 0x80 ? 3 * 2 ** ((flags % 8) + 1) : 0;

/** Where a run of GIF data blocks ends, or null when the file stops first. */
function gifBlocksEnd(bytes: Uint8Array, from: number): number | null {
	let at = from;
	while (at < bytes.length) {
		const length = bytes[at] ?? 0;
		at += length + 1;
		if (length === 0) {
			return at;
		}
	}
	return null;
}

function keepsGifExtension(bytes: Uint8Array, at: number): boolean {
	const label = bytes[at + 1];
	return (
		label === GIF_FRAME_CONTROL ||
		(label === GIF_APPLICATION &&
			GIF_LOOPS.includes(lettersAt(bytes, at + 3, 11)))
	);
}

export function cleanGif(bytes: Uint8Array): CleanPicture | null {
	let at = GIF_HEADER + gifColours(bytes[10] ?? 0);
	const parts = [bytes.subarray(0, at)];
	let frames = 0;
	while (at < bytes.length && bytes[at] !== GIF_END) {
		const kind = bytes[at];
		if (kind !== GIF_IMAGE && kind !== GIF_EXTENSION) {
			return null;
		}
		const image = kind === GIF_IMAGE;
		const data = image ? at + 11 + gifColours(bytes[at + 9] ?? 0) : at + 2;
		const end = gifBlocksEnd(bytes, data);
		if (end === null) {
			return null;
		}
		if (image || keepsGifExtension(bytes, at)) {
			parts.push(bytes.subarray(at, end));
		}
		frames += image ? 1 : 0;
		at = end;
	}
	if (frames === 0) {
		return null;
	}
	return {
		bytes: joinBytes([...parts, Uint8Array.from([GIF_END])]),
		height: littleEndian(bytes, 8, 2),
		width: littleEndian(bytes, 6, 2),
	};
}

const WEBP_HEADER = 12;
const WEBP_KEPT = new Set(["VP8 ", "VP8L", "ICCP", "ANIM", "ANMF", "ALPH"]);
/** The header flags for profile, see-through parts and animation. */
const WEBP_FLAGS_KEPT = 0b0011_0010;

/** The size a WebP chunk gives, when it is one that gives the size. */
function webpSize(
	name: string,
	data: Uint8Array
): { height: number; width: number } | null {
	if (name === "VP8X") {
		return {
			height: littleEndian(data, 7, 3) + 1,
			width: littleEndian(data, 4, 3) + 1,
		};
	}
	if (name === "VP8 " && bigEndian(data, 3, 3) === 0x9d_01_2a) {
		// The top two bits of each number ask for scaling.
		return {
			height: littleEndian(data, 8, 2) % 0x40_00,
			width: littleEndian(data, 6, 2) % 0x40_00,
		};
	}
	if (name === "VP8L" && data[0] === 0x2f) {
		const packed = littleEndian(data, 1, 4);
		return {
			height: (Math.floor(packed / 0x40_00) % 0x40_00) + 1,
			width: (packed % 0x40_00) + 1,
		};
	}
	return null;
}

export function cleanWebp(bytes: Uint8Array): CleanPicture | null {
	const fileEnd = 8 + littleEndian(bytes, 4, 4);
	if (fileEnd > bytes.length) {
		return null;
	}
	const parts: Uint8Array[] = [];
	let size: { height: number; width: number } | null = null;
	let pictured = false;
	let at = WEBP_HEADER;
	while (at + 8 <= fileEnd) {
		const name = lettersAt(bytes, at, 4);
		const length = littleEndian(bytes, at + 4, 4);
		const dataEnd = at + 8 + length;
		if (dataEnd > fileEnd) {
			return null;
		}
		const chunk = bytes.slice(at, dataEnd);
		// The first size given counts: that of the whole canvas, if there is one.
		size ??= webpSize(name, chunk.subarray(8));
		if (name === "VP8X") {
			// biome-ignore lint/suspicious/noBitwiseOperators: the header packs its flags in one byte
			chunk[8] = (chunk[8] ?? 0) & WEBP_FLAGS_KEPT;
		}
		if (name === "VP8X" || WEBP_KEPT.has(name)) {
			parts.push(chunk);
			if (length % 2 === 1) {
				parts.push(new Uint8Array(1));
			}
		}
		pictured ||= name === "VP8 " || name === "VP8L" || name === "ANMF";
		at = dataEnd + (length % 2);
	}
	if (!(size && pictured)) {
		return null;
	}
	const picture = joinBytes([bytes.subarray(0, WEBP_HEADER), ...parts]);
	new DataView(picture.buffer).setUint32(4, picture.length - 8, true);
	return { bytes: picture, ...size };
}
