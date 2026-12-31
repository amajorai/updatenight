import { describe, expect, it } from "bun:test";
import { readFile } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import { Readable } from "node:stream";
import { readPart } from "./read-capped.ts";
import { type ReadPart, readVideoShape } from "./video-shape.ts";

const CLIP = new URL(
	"../../../../apps/web/e2e/feature-media.clip.webm",
	import.meta.url
);

function box(type: string, ...content: Uint8Array[]): Uint8Array {
	const body = Buffer.concat(content);
	const head = Buffer.alloc(8);
	head.writeUInt32BE(body.length + 8);
	head.write(type, 4, "latin1");
	return Buffer.concat([head, body]);
}

function track(
	handler: string,
	[width, height]: [number, number],
	{ turned = false, version = 0 } = {}
): Uint8Array {
	const matrix = version === 1 ? 52 : 40;
	const header = Buffer.alloc(matrix + 44);
	header[0] = version;
	const one = 65_536;
	const [a, b, c, d] = turned ? [0, one, -one, 0] : [one, 0, 0, one];
	header.writeInt32BE(a, matrix);
	header.writeInt32BE(b, matrix + 4);
	header.writeInt32BE(c, matrix + 12);
	header.writeInt32BE(d, matrix + 16);
	header.writeUInt32BE(width * one, matrix + 36);
	header.writeUInt32BE(height * one, matrix + 40);
	const kind = Buffer.alloc(24);
	kind.write(handler, 8, "latin1");
	return box("trak", box("tkhd", header), box("mdia", box("hdlr", kind)));
}

/** A file on a server, and every part that was asked of it. */
function file(bytes: Uint8Array) {
	const asked: [number, number][] = [];
	const read: ReadPart = (start, length) => {
		asked.push([start, length]);
		return Promise.resolve(bytes.subarray(start, start + length));
	};
	return { asked, read };
}

const START = box("ftyp", Buffer.from("isom0000"));
const SOUND = track("soun", [0, 0]);
const FILM = box("mdat", Buffer.alloc(500_000));

describe("readVideoShape", () => {
	it("reads an MP4 with its header in front", async () => {
		const movie = box("moov", SOUND, track("vide", [1920, 1080]));
		const { asked, read } = file(Buffer.concat([START, movie, FILM]));
		expect(await readVideoShape(read)).toEqual({ height: 1080, width: 1920 });
		expect(asked).toHaveLength(1);
	});

	it("skips the film to a header at the end", async () => {
		const movie = box("moov", track("vide", [1280, 720], { version: 1 }));
		const { asked, read } = file(Buffer.concat([START, FILM, movie]));
		expect(await readVideoShape(read)).toEqual({ height: 720, width: 1280 });
		expect(asked.map(([start]) => start)).toEqual([
			0,
			START.length + FILM.length,
		]);
	});

	it("reads the rest of a header that is longer than the first part", async () => {
		const long = box("trak", box("free", Buffer.alloc(200_000)));
		const movie = box("moov", long, track("vide", [640, 360]));
		const { read } = file(Buffer.concat([START, movie]));
		expect(await readVideoShape(read)).toEqual({ height: 360, width: 640 });
	});

	it("turns the size of a video that was held upright", async () => {
		const movie = box("moov", track("vide", [1920, 1080], { turned: true }));
		const { read } = file(Buffer.concat([START, movie]));
		expect(await readVideoShape(read)).toEqual({ height: 1920, width: 1080 });
	});

	it("reads a real WebM clip", async () => {
		const { read } = file(await readFile(CLIP));
		expect(await readVideoShape(read)).toEqual({ height: 180, width: 320 });
	});

	it("takes the largest size of an HLS list", async () => {
		const list = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,CODECS="avc1"
low.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080
high.m3u8`;
		const { read } = file(Buffer.from(list));
		expect(await readVideoShape(read)).toEqual({ height: 1080, width: 1920 });
	});

	it("knows no size of a file that is cut, broken or has no picture", async () => {
		const movie = box("moov", track("vide", [1920, 1080]));
		const broken = [
			Buffer.alloc(0),
			Buffer.from("<!doctype html><p>Not found</p>"),
			Buffer.concat([START, movie.subarray(0, 60)]),
			Buffer.concat([START, box("moov", SOUND)]),
			Buffer.concat([START, box("moov", track("vide", [0, 0]))]),
			(await readFile(CLIP)).subarray(0, 200),
			Buffer.alloc(70_000, 0xff),
		];
		for (const bytes of broken) {
			expect(await readVideoShape(file(bytes).read)).toBeUndefined();
		}
		expect(
			await readVideoShape(() => Promise.reject(new Error("down")))
		).toBeUndefined();
	});
});

describe("readPart", () => {
	function answer(statusCode: number, range?: string) {
		const chunks = [
			Buffer.from("abcd"),
			Buffer.from("efgh"),
			Buffer.from("ij"),
		];
		return Object.assign(Readable.from(chunks), {
			headers: range ? { "content-range": range } : {},
			statusCode,
		}) as unknown as IncomingMessage;
	}
	const text = (bytes?: Uint8Array) => bytes && new TextDecoder().decode(bytes);

	it("reads the part that was asked for", async () => {
		const part = await readPart(answer(206, "bytes 5-14/90"), 5, 10);
		expect(text(part)).toBe("abcdefghij");
	});

	it("stops early in a file that comes whole, and closes it", async () => {
		const whole = answer(200);
		expect(text(await readPart(whole, 0, 6))).toBe("abcdef");
		expect(whole.destroyed).toBe(true);
	});

	it("refuses another part than the one asked for", async () => {
		expect(await readPart(answer(200), 5, 6)).toBeUndefined();
		expect(await readPart(answer(206, "bytes 0-5/90"), 5, 6)).toBeUndefined();
		expect(await readPart(answer(206), 0, 6)).toBeUndefined();
	});
});
