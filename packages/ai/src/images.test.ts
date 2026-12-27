import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";

mock.module("@updatenight/env/server", () => ({
	env: {
		R2_ACCESS_KEY_ID: "fixture",
		R2_ACCOUNT_ID: "fixture",
		R2_BUCKET: "fixture",
		R2_PUBLIC_URL: "https://images.example.com",
		R2_SECRET_ACCESS_KEY: "fixture",
	},
}));

interface Put {
	ContentType: string;
	Key: string;
}

const stored: Put[] = [];
mock.module("@aws-sdk/client-s3", () => ({
	PutObjectCommand: class {
		input: Put;
		constructor(input: Put) {
			this.input = input;
		}
	},
	S3Client: class {
		send(command: { input: Put }) {
			stored.push(command.input);
			return Promise.resolve({});
		}
	},
}));
// No browser: these tests are about the pictures a page names.
mock.module("playwright", () => ({
	chromium: { launch: () => Promise.reject(new Error("no browser")) },
}));

const { capturePageImages, extractReadmeImages, uploadToR2 } = await import(
	"./images.ts"
);

const PAGE = "https://tool.example.com/";
const HTML = '<meta property="og:image" content="/cover.jpg">';
const README = "![shot](https://tool.example.com/shot.jpg)";

/** A file that starts with these bytes. */
function file(...start: number[]): Uint8Array<ArrayBuffer> {
	const bytes = new Uint8Array(64);
	bytes.set(start);
	return bytes;
}

const PNG = file(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const SVG = `<svg xmlns="http://www.w3.org/2000/svg">${" ".repeat(40)}</svg>`;
const WEB_PAGE = `<!doctype html><title>Not here</title>${" ".repeat(40)}`;

/** Every request gets this answer. */
function answer(body: BodyInit, type: string, status = 200) {
	spyOn(globalThis, "fetch").mockImplementation(
		Object.assign(
			() =>
				Promise.resolve(
					new Response(body, { status, headers: { "content-type": type } })
				),
			{ preconnect: globalThis.fetch.preconnect }
		)
	);
}

afterEach(() => {
	mock.restore();
	stored.length = 0;
});

describe("pictures an import may store", () => {
	const refused: [string, BodyInit, string, number?][] = [
		["a web page", WEB_PAGE, "text/html"],
		["a web page called a picture", WEB_PAGE, "image/jpeg"],
		["an empty file", "", "image/jpeg"],
		["a short text", "Not found", "text/plain"],
		["an SVG", SVG, "image/svg+xml"],
		["a picture sent with an error", PNG, "image/png", 404],
	];
	for (const [name, body, type, status] of refused) {
		test(`${name} is never stored or linked`, async () => {
			answer(body, type, status);
			expect(await capturePageImages(PAGE, HTML)).toEqual({ screenshots: [] });
			expect(await extractReadmeImages(README, PAGE)).toEqual([]);
			expect(stored).toEqual([]);
		});
	}

	test("a picture is stored under the type of its bytes, not of the answer", async () => {
		answer(PNG, "image/jpeg");
		const { ogImage } = await capturePageImages(PAGE, HTML);
		expect(ogImage).toBe("https://images.example.com/og/tool-example-com-.png");
		expect(await extractReadmeImages(README, PAGE)).toEqual([
			"https://images.example.com/content/tool-example-com-shot-jpg.png",
		]);
		expect(stored.map((put) => put.ContentType)).toEqual([
			"image/png",
			"image/png",
		]);
	});

	test("the upload helper refuses a file that is not a picture", async () => {
		const text = new TextEncoder().encode(WEB_PAGE);
		await expect(uploadToR2(text, "og/x.jpg", "image/jpeg")).rejects.toThrow(
			"not a picture"
		);
		expect(stored).toEqual([]);
	});
});
