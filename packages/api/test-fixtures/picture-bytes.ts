// Small pictures built byte by byte, for the tests of uploads. Each can carry
// the notes a camera or a program writes, so a test can see them go.

const letters = (text: string) =>
	[...text].map((letter) => letter.charCodeAt(0));
const big = (value: number, length: number) =>
	Array.from(
		{ length },
		(_, index) => Math.floor(value / 256 ** (length - 1 - index)) % 256
	);
const little = (value: number, length: number) => big(value, length).reverse();

/** Words no stored picture may hold. */
export const SECRET = "GPS 1.3521 103.8198";

const segment = (marker: number, data: number[]) => [
	0xff,
	marker,
	...big(data.length + 2, 2),
	...data,
];

/** The EXIF block of a phone: how it was held, then where it was. */
function exif(orientation: number): number[] {
	return segment(0xe1, [
		...letters("Exif\0\0II*\0"),
		...little(8, 4),
		...little(1, 2),
		...little(0x01_12, 2),
		...little(3, 2),
		...little(1, 4),
		...little(orientation, 4),
		...little(0, 4),
		...letters(SECRET),
	]);
}

/** A JPEG of 40 by 30 pixels, with camera notes and a tail after its end. */
export function jpegBytes({
	height = 30,
	orientation = 1,
	width = 40,
} = {}): Uint8Array<ArrayBuffer> {
	return Uint8Array.from([
		...[0xff, 0xd8],
		...exif(orientation),
		...segment(0xfe, letters(SECRET)),
		...segment(0xe2, letters("ICC_PROFILE\0colours")),
		...segment(0xc0, [8, ...big(height, 2), ...big(width, 2), 1, 1, 0x11, 0]),
		...segment(0xda, [1, 1, 0, 0, 63, 0]),
		// An escaped FF and a restart mark are part of the picture data.
		...[0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56],
		...[0xff, 0xd9],
		...letters(SECRET),
	]);
}

const chunk = (name: string, data: number[]) => [
	...big(data.length, 4),
	...letters(name),
	...data,
	...[0, 0, 0, 0],
];

/** A PNG that says it is `width` by `height`, with a note and a tail. */
export function pngBytes({
	height = 30,
	width = 40,
} = {}): Uint8Array<ArrayBuffer> {
	return Uint8Array.from([
		...[0x89, ...letters("PNG\r\n\x1a\n")],
		...chunk("IHDR", [...big(width, 4), ...big(height, 4), 8, 6, 0, 0, 0]),
		...chunk("tEXt", letters(SECRET)),
		...chunk("eXIf", letters(SECRET)),
		...chunk("IDAT", [1, 2, 3]),
		...chunk("IEND", []),
		...letters(SECRET),
	]);
}

/** A GIF of two frames that repeats, with a comment and a tail. */
export function gifBytes(): Uint8Array<ArrayBuffer> {
	const frame = [
		...[0x21, 0xf9, 4, 0, 10, 0, 0, 0],
		...[0x2c, 0, 0, 0, 0, ...little(40, 2), ...little(30, 2), 0],
		...[2, 2, 0x4c, 1, 0],
	];
	return Uint8Array.from([
		...letters("GIF89a"),
		...little(40, 2),
		...little(30, 2),
		...[0x80, 0, 0],
		...[0, 0, 0, 255, 255, 255],
		...[0x21, 0xff, 11, ...letters("NETSCAPE2.0"), 3, 1, 0, 0, 0],
		...[0x21, 0xfe, SECRET.length, ...letters(SECRET), 0],
		...frame,
		...frame,
		0x3b,
		...letters(SECRET),
	]);
}

const riff = (name: string, data: number[]) => [
	...letters(name),
	...little(data.length, 4),
	...data,
	...(data.length % 2 === 1 ? [0] : []),
];

/** A WebP with a canvas of 40 by 30 that announces and carries EXIF notes. */
export function webpBytes(): Uint8Array<ArrayBuffer> {
	const body = [
		...letters("WEBP"),
		...riff("VP8X", [0x1c, 0, 0, 0, ...little(39, 3), ...little(29, 3)]),
		...riff("VP8 ", [0, 0, 0, 0x9d, 0x01, 0x2a, ...little(40, 2), 30, 0, 7]),
		...riff("EXIF", letters(SECRET)),
		...riff("XMP ", letters(SECRET)),
	];
	return Uint8Array.from([
		...letters("RIFF"),
		...little(body.length, 4),
		...body,
		...letters(SECRET),
	]);
}
