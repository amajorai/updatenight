/**
 * The width and height of a video file, read from its first bytes, so a page
 * can give the player its shape before the file loads. Only the header is
 * read, in a few small parts: MP4 and MOV (the box of the video track), WebM
 * (the video element) and HLS (the sizes in the list). Anything else, and
 * anything broken, is a size we do not know, never an error.
 */
export interface VideoShape {
	height: number;
	width: number;
}

/** Reads `length` bytes from `start`; undefined when the server cannot. */
export type ReadPart = (
	start: number,
	length: number
) => Promise<Uint8Array | undefined>;

const PART_BYTES = 64 * 1024;
/** The header of an hour of video is about 1 MB. */
const HEADER_MAX_BYTES = 2 * 1024 * 1024;
/** Boxes before the header: type, space, the video itself. */
const BOXES_MAX = 8;
const SIDE_MIN = 16;
const SIDE_MAX = 16_384;

const HLS_RE = /^\uFEFF?#EXTM3U/;
const HLS_SIZE_RE = /[:,]RESOLUTION=(\d{2,5})x(\d{2,5})/gi;
const BOX_TYPE_RE = /^[\w ©-]{4}$/;

const MATROSKA = 0x1a_45_df_a3;
const SEGMENT = 0x18_53_80_67;
const TRACKS = 0x16_54_ae_6b;
const CLUSTER = 0x1f_43_b6_75;
const TRACK = 0xae;
const VIDEO = 0xe0;
const PIXEL_WIDTH = 0xb0;
const PIXEL_HEIGHT = 0xba;
const DISPLAY_WIDTH = 0x54_b0;
const DISPLAY_HEIGHT = 0x54_ba;
const DISPLAY_UNIT = 0x54_b2;

const viewOf = (bytes: Uint8Array) =>
	new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function sizeOf(width: number, height: number): VideoShape | undefined {
	const size = { height: Math.round(height), width: Math.round(width) };
	const fits = (side: number) => side >= SIDE_MIN && side <= SIDE_MAX;
	return fits(size.width) && fits(size.height) ? size : undefined;
}

interface Box {
	/** Where its content starts, counted from the start of the box. */
	body: number;
	/** Its whole length; Infinity when it runs to the end of the file. */
	size: number;
	type: string;
}

function boxAt(bytes: Uint8Array, at: number): Box | undefined {
	if (at + 8 > bytes.length) {
		return;
	}
	const view = viewOf(bytes);
	const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
	const short = view.getUint32(at);
	if (!BOX_TYPE_RE.test(type)) {
		return;
	}
	if (short === 0) {
		return { body: 8, size: Number.POSITIVE_INFINITY, type };
	}
	if (short === 1) {
		const size =
			at + 16 <= bytes.length ? Number(view.getBigUint64(at + 8)) : 0;
		return size >= 16 ? { body: 16, size, type } : undefined;
	}
	return short >= 8 ? { body: 8, size: short, type } : undefined;
}

/** The content of each box in `bytes` of this type, as far as it was read. */
function boxes(bytes: Uint8Array, wanted: string): Uint8Array[] {
	const found: Uint8Array[] = [];
	let at = 0;
	for (let box = boxAt(bytes, at); box; box = boxAt(bytes, at)) {
		if (box.type === wanted) {
			found.push(bytes.subarray(at + box.body, at + box.size));
		}
		at += box.size;
	}
	return found;
}

/** The size a track header gives, turned when the phone was held upright. */
function trackSize(header: Uint8Array): VideoShape | undefined {
	const matrix = header[0] === 1 ? 52 : 40;
	if (header.length < matrix + 44) {
		return;
	}
	const view = viewOf(header);
	const width = view.getUint32(matrix + 36) / 65_536;
	const height = view.getUint32(matrix + 40) / 65_536;
	const turned = view.getInt32(matrix) === 0 && view.getInt32(matrix + 4) !== 0;
	return turned ? sizeOf(height, width) : sizeOf(width, height);
}

/** The size of the first video track in the content of a `moov` box. */
function movieSize(movie: Uint8Array): VideoShape | undefined {
	for (const track of boxes(movie, "trak")) {
		const handler = boxes(track, "mdia").flatMap((media) =>
			boxes(media, "hdlr")
		)[0];
		const [header] = boxes(track, "tkhd");
		if (
			header &&
			handler &&
			String.fromCharCode(...handler.subarray(8, 12)) === "vide"
		) {
			return trackSize(header);
		}
	}
	return;
}

async function mp4Size(
	first: Uint8Array,
	read: ReadPart
): Promise<VideoShape | undefined> {
	let at = 0;
	for (let step = 0; step < BOXES_MAX; step++) {
		const part =
			at + 16 <= first.length ? first.subarray(at) : await read(at, PART_BYTES);
		const box = part && boxAt(part, 0);
		if (!(part && box)) {
			return;
		}
		if (box.type === "moov") {
			const early = movieSize(part.subarray(box.body, box.size));
			if (early || box.size <= part.length) {
				return early;
			}
			// The video track can come after a long sound track.
			const whole = await read(at, Math.min(box.size, HEADER_MAX_BYTES));
			return whole && movieSize(whole.subarray(box.body, box.size));
		}
		at += box.size;
		if (!Number.isSafeInteger(at)) {
			return;
		}
	}
	return;
}

/** A Matroska number of 1 to 8 bytes; an id keeps its length mark. */
function numberAt(
	bytes: Uint8Array,
	at: number,
	isId: boolean
): { length: number; value: number } | undefined {
	const lead = bytes[at];
	if (!lead) {
		return;
	}
	const length = Math.clz32(lead) - 23;
	if (at + length > bytes.length) {
		return;
	}
	let value = isId ? lead : lead % 2 ** (8 - length);
	let open = value === 2 ** (8 - length) - 1;
	for (const byte of bytes.subarray(at + 1, at + length)) {
		value = value * 256 + byte;
		open &&= byte === 255;
	}
	// All ones is a length that is not known: it runs to the end.
	return { length, value: open && !isId ? Number.POSITIVE_INFINITY : value };
}

interface Element {
	body: Uint8Array;
	id: number;
}

function* elements(bytes: Uint8Array): Generator<Element> {
	let at = 0;
	while (at < bytes.length) {
		const id = numberAt(bytes, at, true);
		const size = id && numberAt(bytes, at + id.length, false);
		if (!(id && size)) {
			return;
		}
		const start = at + id.length + size.length;
		yield { body: bytes.subarray(start, start + size.value), id: id.value };
		at = start + size.value;
	}
}

function child(bytes: Uint8Array, id: number, before?: number) {
	for (const element of elements(bytes)) {
		if (element.id === id) {
			return element.body;
		}
		if (element.id === before) {
			return;
		}
	}
	return;
}

function webmSize(first: Uint8Array): VideoShape | undefined {
	const segment = child(first, SEGMENT);
	const tracks = segment && child(segment, TRACKS, CLUSTER);
	for (const track of tracks ? elements(tracks) : []) {
		const video = track.id === TRACK ? child(track.body, VIDEO) : undefined;
		if (!video) {
			continue;
		}
		const value = (id: number) =>
			child(video, id)?.reduce((sum, byte) => sum * 256 + byte, 0) ?? 0;
		const inPixels = value(DISPLAY_UNIT) === 0;
		return (
			(inPixels && sizeOf(value(DISPLAY_WIDTH), value(DISPLAY_HEIGHT))) ||
			sizeOf(value(PIXEL_WIDTH), value(PIXEL_HEIGHT))
		);
	}
	return;
}

/** The largest size in an HLS list; a list of one quality names none. */
function hlsSize(text: string): VideoShape | undefined {
	let largest: VideoShape | undefined;
	for (const [, width, height] of text.matchAll(HLS_SIZE_RE)) {
		const size = sizeOf(Number(width), Number(height));
		if (size && size.width > (largest?.width ?? 0)) {
			largest = size;
		}
	}
	return largest;
}

/** The size of a video file, or undefined when its header does not say. */
export async function readVideoShape(
	read: ReadPart
): Promise<VideoShape | undefined> {
	try {
		const first = await read(0, PART_BYTES);
		if (!first || first.length < 8) {
			return;
		}
		if (viewOf(first).getUint32(0) === MATROSKA) {
			return webmSize(first);
		}
		const start = new TextDecoder().decode(first.subarray(0, 16));
		return HLS_RE.test(start)
			? hlsSize(new TextDecoder().decode(first))
			: await mp4Size(first, read);
	} catch {
		// A server that is slow or down: the video plays all the same.
		return;
	}
}
