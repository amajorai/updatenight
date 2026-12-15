import type { ImageData, Slide } from "./types";

/** Only a picture loaded by `loadImage` is drawn; any other string is not. */
export function isImageData(src: string | undefined): src is ImageData {
	return typeof src === "string" && src.startsWith("data:image/");
}

/**
 * Whether a slide has a picture to draw. Every slide should have one, as
 * its card on the site has: a tool its cover, or its maker's logo as the
 * last resort, a story its picture, or its outlet's logo as the last
 * resort. `pickSlides` leaves out an item this says no to. The end slide
 * always has the Update Night mark.
 */
export function hasPicture(slide: Slide): boolean {
	if (slide.type === "tool") {
		return isImageData(slide.cover) || isImageData(slide.logo);
	}
	if (slide.type === "news") {
		return isImageData(slide.image) || isImageData(slide.logo);
	}
	return true;
}

/** A picture's own size, in pixels. */
export interface PictureSize {
	height: number;
	width: number;
}

/** The shape taken for a picture whose size cannot be read: a usual cover. */
export const USUAL_SHAPE = 1200 / 630;

const BASE64 = ";base64,";
const PNG = "89504e470d0a1a0a";
const SHORT = 0x1_00_00;
const VP8L_FIELD = 0x40_00;
const JPEG_FRAMES_FROM = 0xc0;
const JPEG_FRAMES_TO = 0xcf;
/** Markers in the range of the frames that are tables, not frames. */
const JPEG_TABLES = [0xc4, 0xc8, 0xcc];
const JPEG_BARE_FROM = 0xd0;
const JPEG_BARE_TO = 0xd9;

function sized(width: number, height: number): PictureSize | undefined {
	return width > 0 && height > 0 ? { height, width } : undefined;
}

function pngSize(bytes: Buffer): PictureSize | undefined {
	return bytes.length >= 24
		? sized(bytes.readUInt32BE(16), bytes.readUInt32BE(20))
		: undefined;
}

function gifSize(bytes: Buffer): PictureSize | undefined {
	return bytes.length >= 10
		? sized(bytes.readUInt16LE(6), bytes.readUInt16LE(8))
		: undefined;
}

/** The three kinds of WebP keep their size in different places. */
function webpSize(bytes: Buffer): PictureSize | undefined {
	if (bytes.length < 30) {
		return;
	}
	const kind = bytes.toString("latin1", 12, 16);
	if (kind === "VP8X") {
		return sized(bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1);
	}
	if (kind === "VP8L") {
		const bits = bytes.readUInt32LE(21);
		return sized(
			(bits % VP8L_FIELD) + 1,
			(Math.floor(bits / VP8L_FIELD) % VP8L_FIELD) + 1
		);
	}
	if (kind === "VP8 ") {
		return sized(
			bytes.readUInt16LE(26) % VP8L_FIELD,
			bytes.readUInt16LE(28) % VP8L_FIELD
		);
	}
}

/** A JPEG is a row of segments; the frame segment has the size. */
function jpegSize(bytes: Buffer): PictureSize | undefined {
	let at = 2;
	while (at + 9 <= bytes.length) {
		const marker = bytes[at + 1] ?? 0;
		if (bytes[at] !== 0xff || marker === 0xff) {
			at += 1;
		} else if (marker >= JPEG_BARE_FROM && marker <= JPEG_BARE_TO) {
			at += 2;
		} else if (
			marker >= JPEG_FRAMES_FROM &&
			marker <= JPEG_FRAMES_TO &&
			!JPEG_TABLES.includes(marker)
		) {
			return sized(bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5));
		} else {
			at += 2 + (bytes.readUInt16BE(at + 2) % SHORT);
		}
	}
}

/**
 * A loaded picture's own size, read from the first bytes of its file: PNG,
 * JPEG, WebP or GIF. Nothing when it cannot be read. A slide needs it to
 * draw the picture whole, in its own shape, and never crop it.
 */
export function sizeOf(src: ImageData | undefined): PictureSize | undefined {
	const at = src?.indexOf(BASE64) ?? -1;
	if (!src || at < 0) {
		return;
	}
	try {
		const bytes = Buffer.from(src.slice(at + BASE64.length), "base64");
		if (bytes.toString("hex", 0, 8) === PNG) {
			return pngSize(bytes);
		}
		const start = bytes.toString("latin1", 0, 4);
		if (start.startsWith("GIF8")) {
			return gifSize(bytes);
		}
		if (start === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP") {
			return webpSize(bytes);
		}
		if (bytes[0] === 0xff && bytes[1] === 0xd8) {
			return jpegSize(bytes);
		}
	} catch {
		// A file cut short reads past its end: its size is not known.
	}
}

/**
 * The size to draw a picture at: as wide as `width`, its height following
 * its own shape; when that is taller than `room`, smaller, still in its own
 * shape. Never cropped and never stretched.
 */
export function fitPicture(
	size: PictureSize | undefined,
	width: number,
	room: number
): PictureSize {
	const shape = size ? size.width / size.height : USUAL_SHAPE;
	const height = Math.max(0, Math.min(width / shape, room));
	return {
		height: Math.round(height),
		width: Math.min(width, Math.round(height * shape)),
	};
}
