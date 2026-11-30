/**
 * The smallest headers of PNG, JPEG, GIF and WebP files that carry a size,
 * for tests of the image size reader and the image fetches. Tests only.
 */

export function pngBytes(width: number, height: number): Uint8Array {
	const bytes = new Uint8Array(40);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
	bytes.set([0x49, 0x48, 0x44, 0x52], 12);
	const view = new DataView(bytes.buffer);
	view.setUint32(16, width);
	view.setUint32(20, height);
	return bytes;
}

export function jpegBytes(width: number, height: number): Uint8Array {
	// SOI, an APP0 segment, then SOF0 with the size.
	const bytes = new Uint8Array(40);
	bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]);
	bytes.set([0xff, 0xc0, 0x00, 0x11, 0x08], 8);
	const view = new DataView(bytes.buffer);
	view.setUint16(13, height);
	view.setUint16(15, width);
	return bytes;
}

export function gifBytes(width: number, height: number): Uint8Array {
	// imageSize wants at least 24 bytes of header.
	const bytes = new Uint8Array(32);
	bytes.set(new TextEncoder().encode("GIF89a"));
	const view = new DataView(bytes.buffer);
	view.setUint16(6, width, true);
	view.setUint16(8, height, true);
	return bytes;
}

export function webpBytes(width: number, height: number): Uint8Array {
	const bytes = new Uint8Array(40);
	const text = (at: number, value: string) =>
		bytes.set(
			[...value].map((char) => char.charCodeAt(0)),
			at
		);
	text(0, "RIFF");
	text(8, "WEBP");
	text(12, "VP8X");
	const w = width - 1;
	const h = height - 1;
	bytes.set(
		[w % 256, Math.floor(w / 256) % 256, Math.floor(w / 65_536) % 256],
		24
	);
	bytes.set(
		[h % 256, Math.floor(h / 256) % 256, Math.floor(h / 65_536) % 256],
		27
	);
	return bytes;
}
