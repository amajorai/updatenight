import {
	bigEndian,
	type CleanPicture,
	joinBytes,
	lettersAt,
	littleEndian,
} from "./byte-reader.ts";

const MARKER = 0xff;
const START = 0xd8;
const END = 0xd9;
const SCAN = 0xda;
const COMMENT = 0xfe;
const APP0 = 0xe0;
const APP1 = 0xe1;
const APP2 = 0xe2;
const APP14 = 0xee;
const APP15 = 0xef;
/** Frame markers that hold the size; C4, C8 and CC mean other things. */
const NOT_FRAMES = [0xc4, 0xc8, 0xcc];
const ORIENTATION_TAG = 0x01_12;
/** From this orientation on, the picture is shown on its side. */
const FIRST_SIDEWAYS = 5;

const isRestart = (marker: number) => marker >= 0xd0 && marker <= 0xd7;
const isFrame = (marker: number) =>
	marker >= 0xc0 && marker <= 0xcf && !NOT_FRAMES.includes(marker);

/** How the camera was held (1 to 8), read from the EXIF block; 1 if unsaid. */
function orientationOf(data: Uint8Array): number {
	if (lettersAt(data, 0, 4) !== "Exif") {
		return 1;
	}
	const tiff = data.subarray(6);
	const read = lettersAt(tiff, 0, 2) === "II" ? littleEndian : bigEndian;
	const directory = read(tiff, 4, 4);
	const entries = read(tiff, directory, 2);
	for (let index = 0; index < entries; index += 1) {
		const entry = directory + 2 + index * 12;
		if (entry + 12 > tiff.length) {
			return 1;
		}
		if (read(tiff, entry, 2) === ORIENTATION_TAG) {
			const value = read(tiff, entry + 8, 2);
			return value >= 1 && value <= 8 ? value : 1;
		}
	}
	return 1;
}

/** An EXIF block that says how the picture is turned and nothing else. */
function orientationBlock(orientation: number): Uint8Array {
	return Uint8Array.from([
		MARKER,
		APP1,
		...[0, 34],
		...[0x45, 0x78, 0x69, 0x66, 0, 0],
		...[0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8],
		...[0, 1],
		...[0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0],
		...[0, 0, 0, 0],
	]);
}

/** The segment as it is kept, or null when it does not draw the picture. */
function keptSegment(marker: number, segment: Uint8Array): Uint8Array | null {
	const data = segment.subarray(4);
	if (marker === APP0) {
		// The header without its small preview, which can show another picture.
		return lettersAt(data, 0, 5) === "JFIF\0" && data.length >= 14
			? joinBytes([
					Uint8Array.from([MARKER, APP0, 0, 16]),
					data.subarray(0, 12),
					Uint8Array.from([0, 0]),
				])
			: null;
	}
	if (marker === APP2) {
		return lettersAt(data, 0, 12) === "ICC_PROFILE\0" ? segment : null;
	}
	if (marker === APP14) {
		return lettersAt(data, 0, 5) === "Adobe" ? segment : null;
	}
	const extra = (marker >= APP0 && marker <= APP15) || marker === COMMENT;
	return extra ? null : segment;
}

/** Where the picture data after a scan header ends: at the next marker. */
function scanEnd(bytes: Uint8Array, from: number): number {
	let at = bytes.indexOf(MARKER, from);
	while (at !== -1 && at + 1 < bytes.length) {
		const next = bytes[at + 1] ?? 0;
		if (next !== 0 && next !== MARKER && !isRestart(next)) {
			return at;
		}
		at = bytes.indexOf(MARKER, at + 1);
	}
	return bytes.length;
}

/** The segment that starts at a marker; null when the file ends inside it. */
function segmentAt(bytes: Uint8Array, at: number): Uint8Array | null {
	const length = bigEndian(bytes, at + 2, 2);
	const end = at + 2 + length;
	return length < 2 || end > bytes.length ? null : bytes.subarray(at, end);
}

/** What was read of a JPEG so far. */
interface JpegParts {
	orientation: number;
	parts: Uint8Array[];
	scans: number;
	size: { height: number; width: number } | null;
}

function addSegment(found: JpegParts, marker: number, segment: Uint8Array) {
	if (marker === APP1 && found.orientation === 1) {
		found.orientation = orientationOf(segment.subarray(4));
	}
	if (isFrame(marker) && !found.size) {
		found.size = {
			height: bigEndian(segment, 5, 2),
			width: bigEndian(segment, 7, 2),
		};
	}
	const kept = keptSegment(marker, segment);
	if (kept) {
		found.parts.push(kept);
	}
}

/** Walks the file marker by marker; null when it breaks off or is no JPEG. */
function readParts(bytes: Uint8Array): JpegParts | null {
	const found: JpegParts = { orientation: 1, parts: [], scans: 0, size: null };
	let at = 2;
	while (at + 1 < bytes.length) {
		if (bytes[at] !== MARKER) {
			return null;
		}
		const marker = bytes[at + 1] ?? 0;
		if (marker === MARKER) {
			// Fill bytes may stand in front of a marker.
			at += 1;
			continue;
		}
		if (marker === END) {
			break;
		}
		const segment = segmentAt(bytes, at);
		if (!segment) {
			return null;
		}
		addSegment(found, marker, segment);
		at += segment.length;
		if (marker === SCAN) {
			const end = scanEnd(bytes, at);
			found.scans += 1;
			found.parts.push(bytes.subarray(at, end));
			at = end;
		}
	}
	return found;
}

/**
 * The JPEG without its camera notes (place, time, device), comments, previews
 * and anything after its end. How the camera was held is kept, so it still
 * shows upright, and the size is the size it is shown at. Null when it is
 * not a whole JPEG.
 */
export function cleanJpeg(bytes: Uint8Array): CleanPicture | null {
	const found = readParts(bytes);
	if (!found?.size || found.scans === 0) {
		return null;
	}
	const { orientation, parts, size } = found;
	const sideways = orientation >= FIRST_SIDEWAYS;
	return {
		bytes: joinBytes([
			Uint8Array.from([MARKER, START]),
			...(orientation > 1 ? [orientationBlock(orientation)] : []),
			...parts,
			Uint8Array.from([MARKER, END]),
		]),
		height: sideways ? size.width : size.height,
		width: sideways ? size.height : size.width,
	};
}
