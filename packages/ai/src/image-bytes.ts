/** What a picture file is, read from its first bytes. */
export interface ImageFileType {
	contentType: string;
	ext: "avif" | "gif" | "jpg" | "png" | "webp";
}

/** The shortest file that can hold the header of one of the types below. */
const MIN_BYTES = 24;

function ascii(bytes: Uint8Array, at: number, length: number): string {
	return String.fromCharCode(...bytes.subarray(at, at + length));
}

/**
 * The type of a PNG, JPEG, GIF, WebP or AVIF file, or null for anything else:
 * a web page, a text, an empty file or an SVG, whatever the server called it.
 */
export function imageFileType(bytes: Uint8Array): ImageFileType | null {
	if (bytes.length < MIN_BYTES) {
		return null;
	}
	if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === "PNG") {
		return { contentType: "image/png", ext: "png" };
	}
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
		return { contentType: "image/jpeg", ext: "jpg" };
	}
	if (ascii(bytes, 0, 4) === "GIF8") {
		return { contentType: "image/gif", ext: "gif" };
	}
	if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
		return { contentType: "image/webp", ext: "webp" };
	}
	const brand = ascii(bytes, 4, 8);
	if (brand === "ftypavif" || brand === "ftypavis") {
		return { contentType: "image/avif", ext: "avif" };
	}
	return null;
}
