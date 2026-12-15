/** Test pictures for the news image tests: real ones and header-only fakes. */
import { crc32, deflateSync } from "node:zlib";

const ONE_PIXEL_PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64"
);

interface TestImage {
	bytes: () => Promise<Uint8Array>;
	png: () => TestImage;
	resize: (width: number, height?: number) => TestImage;
}
const BunImage = (
	globalThis as unknown as {
		Bun: { Image: new (input: Uint8Array) => TestImage };
	}
).Bun.Image;

export function picture(width: number, height: number): Promise<Uint8Array> {
	return new BunImage(ONE_PIXEL_PNG).resize(width, height).png().bytes();
}

function pngChunk(type: string, data: Uint8Array): Buffer {
	const out = Buffer.alloc(12 + data.byteLength);
	out.writeUInt32BE(data.byteLength, 0);
	out.write(type, 4, "ascii");
	out.set(data, 8);
	// zlib's crc32 answers an unsigned 32 bit number already.
	out.writeUInt32BE(
		crc32(out.subarray(4, 8 + data.byteLength)),
		8 + data.byteLength
	);
	return out;
}

/** A valid PNG signature and header with almost no pixel data behind it. */
export function pngHeaderOnly(width: number, height: number): Uint8Array {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8;
	header[9] = 2;
	return Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		pngChunk("IHDR", header),
		pngChunk("IDAT", deflateSync(Buffer.alloc(16))),
		pngChunk("IEND", new Uint8Array()),
	]);
}

/** A JPEG start, a comment and a frame header (SOF0) with no scan data. */
export function jpegHeaderOnly(width: number, height: number): Uint8Array {
	const frame = Buffer.from([
		0xff, 0xc0, 0x00, 0x11, 0x08, 0, 0, 0, 0, 0x03, 0x01, 0x22, 0x00, 0x02,
		0x11, 0x01, 0x03, 0x11, 0x01,
	]);
	frame.writeUInt16BE(height, 5);
	frame.writeUInt16BE(width, 7);
	return Buffer.concat([
		Buffer.from([0xff, 0xd8, 0xff, 0xfe, 0x00, 0x04, 0x68, 0x69]),
		frame,
		Buffer.from([0xff, 0xd9]),
	]);
}
