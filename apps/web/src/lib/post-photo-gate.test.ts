import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { savedEnv, setEnv } from "@updatenight/config/testing/saved-env";
import { NextRequest } from "next/server";
import { config, proxy } from "../../proxy";

const BUCKET = "https://photos.updatenight.test";
const there = () => new Response(null, { status: 200 });
const notFound = () => new Response(null, { status: 404 });

const saved = savedEnv("R2_PUBLIC_URL");
const looked: string[] = [];
const bucket = { answer: there };
const fetching = spyOn(globalThis, "fetch").mockImplementation(((
	address: string,
	init?: RequestInit
) => {
	looked.push(`${init?.method} ${address}`);
	return Promise.resolve().then(() => bucket.answer());
}) as unknown as typeof fetch);

const newPhoto = (host = BUCKET) =>
	`${host}/posts/user-1/${crypto.randomUUID()}.jpg`;

async function copyOf(picture: string) {
	const query = new URLSearchParams({ q: "75", url: picture, w: "640" });
	const response = await proxy(
		new NextRequest(`https://updatenight.test/_next/image?${query}`)
	);
	return {
		cache: response.headers.get("cache-control"),
		passed: response.headers.get("x-middleware-next") === "1",
		status: response.status,
	};
}

const PASSED = { cache: null, passed: true, status: 200 };
const GONE = { cache: "no-store", passed: false, status: 404 };

beforeEach(() => {
	setEnv("R2_PUBLIC_URL", BUCKET);
	looked.length = 0;
	bucket.answer = there;
});

afterAll(() => {
	saved.restore();
	fetching.mockRestore();
});

describe("the smaller copy of a photo of a post", () => {
	test("is asked about: the proxy sees the image optimizer", () => {
		expect(config.matcher).toContain("/_next/image");
	});

	test("is shown while the photo is there, with one look for many copies", async () => {
		const photo = newPhoto();
		expect(await copyOf(photo)).toEqual(PASSED);
		expect(await copyOf(photo)).toEqual(PASSED);
		expect(looked).toEqual([`HEAD ${photo}`]);
	});

	test("ends with the photo, and comes back with it", async () => {
		const photo = newPhoto();
		bucket.answer = notFound;
		expect(await copyOf(photo)).toEqual(GONE);
		bucket.answer = there;
		expect(await copyOf(photo)).toEqual(PASSED);
	});

	test("is shown when the bucket does not answer", async () => {
		bucket.answer = () => {
			throw new Error("no answer");
		};
		expect(await copyOf(newPhoto())).toEqual(PASSED);
		bucket.answer = () => new Response(null, { status: 503 });
		expect(await copyOf(newPhoto())).toEqual(PASSED);
	});

	test("works on the address of the bucket when none is set", async () => {
		setEnv("R2_PUBLIC_URL", undefined);
		bucket.answer = notFound;
		expect(await copyOf(newPhoto("https://pub-1.r2.dev"))).toEqual(GONE);
	});

	test("is not looked at for any other picture", async () => {
		for (const picture of [
			"/logo.png",
			"not an address",
			`${BUCKET}/avatars/user-1/${crypto.randomUUID()}.jpg`,
			newPhoto("https://elsewhere.test"),
			newPhoto("http://photos.updatenight.test"),
		]) {
			expect(await copyOf(picture)).toEqual(PASSED);
		}
		expect(looked).toEqual([]);
	});
});
