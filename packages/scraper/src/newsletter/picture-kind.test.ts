import { describe, expect, it } from "bun:test";
import { crc32, deflateSync } from "node:zlib";
import type { FetchedImage } from "../bulk/guarded-fetch.ts";
import { bannerPicture, loadBannerPictures } from "./banner-pictures.ts";
import { hasClearCorners, isDrawn, pngPixels } from "./picture-kind.ts";

const WIDTH = 640;
const HEIGHT = 336;

type Paint = (x: number, y: number) => [number, number, number];

function chunk(name: string, data: Uint8Array): Buffer {
	const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
	const frame = Buffer.alloc(8);
	frame.writeUInt32BE(data.length, 0);
	frame.writeUInt32BE(crc32(body), 4);
	return Buffer.concat([frame.subarray(0, 4), body, frame.subarray(4)]);
}

/** A PNG file with one colour for each pixel. */
function picture(paint: Paint, width = WIDTH, height = HEIGHT): Uint8Array {
	const head = Buffer.alloc(13);
	head.writeUInt32BE(width, 0);
	head.writeUInt32BE(height, 4);
	head.set([8, 2], 8);
	const rows = Array.from({ length: height }, (_, y) => [
		0,
		...Array.from({ length: width }, (__, x) => paint(x, y)).flat(),
	]);
	return Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		chunk("IHDR", head),
		chunk("IDAT", deflateSync(Buffer.from(rows.flat()))),
		chunk("IEND", new Uint8Array()),
	]);
}

/** A dark card with bright marks, as a title card or a logo is. */
const card: Paint = (x, y) => {
	const letter = (Math.floor(x / 5) * 7 + Math.floor(y / 9) * 3) % 5 > 1;
	const inWord = x > 80 && x < 420 && y % 80 > 50 && letter;
	return inWord || (x > 480 && y > 120) ? [240, 240, 250] : [20, 24, 60];
};

/** Every pixel another colour, as in a photo of leaves. */
const photo: Paint = (x, y) => [
	(x * 73 + y * 151) % 256,
	(x * 199 + y * 37) % 256,
	(x * 17 + y * 211) % 256,
];

const sends =
	(files: Record<string, Uint8Array>) =>
	(url: string): Promise<FetchedImage> => {
		const bytes = files[url];
		return bytes
			? Promise.resolve({
					bytes,
					contentType: "image/png",
					size: { height: HEIGHT, width: WIDTH },
					url,
				})
			: Promise.reject(new Error("404"));
	};

describe("isDrawn", () => {
	it("tells a drawn card from a photo", () => {
		expect(isDrawn(picture(card, 160, 84), "picture")).toBe(true);
		expect(isDrawn(picture(photo, 160, 84), "picture")).toBe(false);
	});

	it("refuses an empty window and a file that is no picture", () => {
		const empty = picture(() => [250, 250, 250], 160, 84);
		expect(isDrawn(empty, "picture")).toBe(false);
		expect(isDrawn(new Uint8Array(200), "logo")).toBe(false);
		expect(pngPixels(new Uint8Array(3))).toBeUndefined();
	});

	it("reads the pixels a file holds", () => {
		const pixels = pngPixels(picture(card, 160, 84));
		expect(pixels?.width).toBe(160);
		expect([...(pixels?.data.slice(0, 3) ?? [])]).toEqual([20, 24, 60]);
		expect(hasClearCorners(picture(card, 160, 84))).toBe(false);
	});
});

describe("the pictures of a banner", () => {
	it("are written again as a small WebP, never the file a site sent", async () => {
		const sent = picture(card);
		const made = await bannerPicture(
			"https://a.example.com/1.png",
			"picture",
			sends({ "https://a.example.com/1.png": sent })
		);
		expect(made?.src).toStartWith("data:image/webp;base64,");
	});

	it("are left out when they are broken, missing, a photo or too slow", async () => {
		const url = "https://a.example.com/1.png";
		const wrong = new TextEncoder().encode("<html>not a picture</html>");
		expect(
			await bannerPicture(url, "picture", sends({ [url]: wrong }))
		).toBeUndefined();
		expect(await bannerPicture(url, "picture", sends({}))).toBeUndefined();
		expect(
			await bannerPicture(url, "picture", sends({ [url]: picture(photo) }))
		).toBeUndefined();
		expect(
			await bannerPicture(url, "picture", () => new Promise(() => undefined), 5)
		).toBeUndefined();
	});

	it("show nothing beside the headline without the one of the top story", async () => {
		const other = "https://a.example.com/2.png";
		const logo = "https://a.example.com/logo.png";
		const { pictures, tiles } = await loadBannerPictures(
			{
				lead: "https://a.example.com/gone.png",
				logos: [
					{ from: ["https://a.example.com/none.png", logo], name: "Ora" },
					{ from: [logo], name: "Ora CLI" },
				],
				seconds: [other],
			},
			sends({ [logo]: picture(card, 320, 320), [other]: picture(card) })
		);
		expect(pictures).toEqual([]);
		// Both tools have the same logo, which is shown once.
		expect(tiles.map(({ name }) => name)).toEqual(["Ora"]);
	});
});
