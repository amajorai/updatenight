// The image optimizer of Next names each cache file
// `${maxAge}.${expireAt}.${etag}.${upstreamEtag}.${extension}`, with the
// upstream etag taken from the image host. A long upstream etag made that name
// pass the 255 byte limit of the file system, so the write failed with
// ENAMETOOLONG and the image was never cached. patches/next@16.4.5.patch keeps
// a long upstream etag as its short hash; these tests hold that in place.
import { describe, expect, test } from "bun:test";
import {
	extractEtag,
	getHash,
} from "next/dist/server/image-optimizer/extract-etag";

// The most a file name may take on Linux and macOS.
const MAX_FILE_NAME_BYTES = 255;
// Letters, digits, "-" and "_": no dot, so the name still splits in five.
const BASE64URL = /^[\w-]+$/;

// The cache file name Next writes (writeToCacheDir in image-optimizer.js).
function cacheFileName(upstreamEtag: string, image: Buffer): string {
	const maxAge = 31_536_000;
	const expireAt = 1_797_292_800_000;
	const etag = getHash([image]);
	const upstream = extractEtag(upstreamEtag, image);
	return `${maxAge}.${expireAt}.${etag}.${upstream}.webp`;
}

const image = Buffer.from("image bytes");
const longValue = (seed: string) =>
	`W/"${seed}${"x".repeat(600 - seed.length - 4)}"`;

describe("image cache file names", () => {
	test("a 600 character upstream etag gives a name under 255 bytes", () => {
		const value = longValue("a");
		expect(value).toHaveLength(600);
		const name = cacheFileName(value, image);
		expect(Buffer.byteLength(name)).toBeLessThan(MAX_FILE_NAME_BYTES);
		// Without the patch the etag alone would be 800 characters.
		expect(Buffer.from(value).toString("base64url").length).toBeGreaterThan(
			MAX_FILE_NAME_BYTES
		);
	});

	test("the name is the same for the same etag", () => {
		const value = longValue("a");
		expect(cacheFileName(value, image)).toBe(cacheFileName(value, image));
	});

	test("distinct long etags give distinct names", () => {
		const names = new Set(
			["a", "b", "c", "ab", "ba"].map((seed) =>
				cacheFileName(longValue(seed), image)
			)
		);
		expect(names.size).toBe(5);
	});

	test("the name keeps the five dot separated parts Next reads back", () => {
		const parts = cacheFileName(longValue("a"), image).split(".");
		expect(parts).toHaveLength(5);
		expect(parts[3]).toMatch(BASE64URL);
	});

	test("a short etag is kept as it was, so existing cache files still match", () => {
		const value = 'W/"5f2b-17c"';
		expect(extractEtag(value, image)).toBe(
			Buffer.from(value).toString("base64url")
		);
	});

	test("with no upstream etag the image hash is used", () => {
		expect(extractEtag(null, image)).toBe(extractEtag(undefined, image));
	});
});
