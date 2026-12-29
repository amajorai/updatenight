import { beforeEach, describe, expect, it, mock } from "bun:test";
import {
	fakeStorage,
	STORAGE_PUBLIC_URL,
} from "../../../test-fixtures/fake-storage.ts";
import {
	gifBytes,
	jpegBytes,
	pngBytes,
	SECRET,
	webpBytes,
} from "../../../test-fixtures/picture-bytes.ts";
import { lettersAt } from "./byte-reader.ts";

const storage = fakeStorage();
mock.module("@aws-sdk/client-s3", () => storage.s3Module);

const {
	checkImage,
	imageTypeOf,
	MAX_IMAGE_BYTES,
	readUploadedImage,
	storeImage,
} = await import("./image-upload.ts");

const WEBP_KEY = /^posts\/user\/[0-9a-f-]{36}\.webp$/;
const textOf = (bytes: Uint8Array) => lettersAt(bytes, 0, bytes.length);
const bytesOf = (text: string) => new TextEncoder().encode(text);

function checked(bytes: Uint8Array) {
	const result = checkImage(bytes);
	if ("error" in result) {
		throw new Error(result.error);
	}
	return result.image;
}

const errorOf = (bytes: Uint8Array) => {
	const result = checkImage(bytes);
	return "error" in result ? result.error : null;
};

const PICTURES = [
	["image/jpeg", jpegBytes()],
	["image/png", pngBytes()],
	["image/gif", gifBytes()],
	["image/webp", webpBytes()],
] as const;

beforeEach(() => storage.reset());

describe("checkImage", () => {
	for (const [type, bytes] of PICTURES) {
		it(`takes ${type} by its bytes and keeps only the picture`, () => {
			expect(textOf(bytes)).toContain(SECRET);
			const image = checked(bytes);
			expect(image).toMatchObject({ height: 30, type, width: 40 });
			expect(textOf(image.bytes)).not.toContain(SECRET);
			// What is kept is a whole picture of the same type and size.
			expect(checked(image.bytes)).toEqual(image);
		});

		it(`refuses ${type} that stops half way`, () => {
			expect(errorOf(bytes.slice(0, 40))).not.toBeNull();
		});
	}

	it("keeps the picture data, the colour profile and how a photo was held", () => {
		const image = checked(jpegBytes({ orientation: 6 }));
		// Shown on its side, so the size is turned as well.
		expect(image).toMatchObject({ height: 40, width: 30 });
		expect(textOf(image.bytes)).toContain("ICC_PROFILE");
		expect(textOf(image.bytes)).toContain("\x12\xff\x00\x34\xff\xd0\x56");
		expect(checked(image.bytes)).toMatchObject({ height: 40, width: 30 });
	});

	it("keeps every frame of a GIF and that it repeats", () => {
		const text = textOf(checked(gifBytes()).bytes);
		expect(text.split("\x21\xf9")).toHaveLength(3);
		expect(text).toContain("NETSCAPE2.0");
	});

	it("takes the notes out of the header flags of a WebP", () => {
		expect(checked(webpBytes()).bytes[20]).toBe(0x10);
	});

	it("refuses anything else, whatever it is called", () => {
		for (const text of [
			"<svg xmlns='http://www.w3.org/2000/svg'><script/></svg>",
			"<!doctype html><script>alert(1)</script>",
			"",
			"\0\0\0\x18ftypheic",
		]) {
			expect(imageTypeOf(bytesOf(text))).toBeNull();
			expect(errorOf(bytesOf(text))).toContain("JPEG, PNG, WebP or GIF");
		}
	});

	it("refuses a page that only starts like a picture", () => {
		expect(errorOf(bytesOf("GIF89a<script>alert(1)</script>"))).toContain(
			"damaged"
		);
	});

	it("refuses a small file that claims a huge picture", () => {
		expect(errorOf(pngBytes({ height: 20_000, width: 20_000 }))).toContain(
			"too many pixels"
		);
		expect(errorOf(pngBytes({ height: 0 }))).toContain("damaged");
	});

	it("refuses more than 8 MB", () => {
		const large = new Uint8Array(MAX_IMAGE_BYTES + 1);
		large.set(jpegBytes());
		expect(errorOf(large)).toContain("8 MB");
	});
});

describe("readUploadedImage", () => {
	it("goes by the bytes, not by the name or type the browser gives", async () => {
		const png = await readUploadedImage(
			new File([pngBytes()], "photo.jpg", { type: "image/jpeg" })
		);
		expect(png).toMatchObject({ image: { type: "image/png" } });
		const page = await readUploadedImage(
			new File(["<html></html>"], "photo.png", { type: "image/png" })
		);
		expect(page).toMatchObject({ status: 400 });
	});

	it("answers 400 without a file and 413 for a file that is too large", async () => {
		expect(await readUploadedImage("text")).toMatchObject({ status: 400 });
		expect(await readUploadedImage(null)).toMatchObject({ status: 400 });
		expect(
			await readUploadedImage(
				new File([new Uint8Array(MAX_IMAGE_BYTES + 1)], "a")
			)
		).toMatchObject({ status: 413 });
	});
});

describe("storeImage", () => {
	it("stores the cleaned picture under a random name of its real type", async () => {
		const image = checked(webpBytes());
		const stored = await storeImage(storage.env, "posts/user", image, "Photo");
		expect(stored?.key).toMatch(WEBP_KEY);
		expect(stored?.url).toBe(`${STORAGE_PUBLIC_URL}/${stored?.key}`);
		expect(storage.calls[0]?.input).toMatchObject({
			Body: image.bytes,
			ContentType: "image/webp",
		});
	});

	it("answers null without storage and when storage refuses", async () => {
		const image = checked(pngBytes());
		storage.failPut = new Error("refused");
		expect(await storeImage(storage.env, "a", image, "Photo")).toBeNull();
		expect(await storeImage({}, "a", image, "Photo")).toBeNull();
	});
});
