import { describe, expect, test } from "bun:test";
import { fakeSend } from "../testing/guarded-send.ts";
import {
	gifBytes,
	jpegBytes,
	pngBytes,
	webpBytes,
} from "../testing/image-bytes.ts";
import type { GuardedResponse, PinnedTarget } from "./guarded-fetch.ts";
import { checkPicture, deadPictureChecker } from "./picture-check.ts";

const URL_A = "https://cdn.example.com/a.jpg";

function resolve(value: string): Promise<PinnedTarget> {
	return Promise.resolve({
		url: new URL(value),
		address: { address: "93.184.215.14", family: 4 },
	});
}

function check(...answers: Partial<GuardedResponse>[]) {
	return checkPicture(URL_A, { resolve, send: fakeSend(answers).send });
}

function failWith(error: Error) {
	return checkPicture(URL_A, { resolve, send: () => Promise.reject(error) });
}

const text = (value: string) => new TextEncoder().encode(value);

function avifBytes(): Uint8Array {
	const bytes = new Uint8Array(32);
	bytes.set(text("ftypavif"), 4);
	return bytes;
}

describe("checkPicture", () => {
	test("every type the site can show is fine, whatever the server calls it", async () => {
		for (const body of [
			pngBytes(10, 10),
			jpegBytes(10, 10),
			gifBytes(10, 10),
			webpBytes(10, 10),
			avifBytes(),
		]) {
			const headers = { "content-type": "application/octet-stream" };
			expect(await check({ body, headers, status: 206 })).toEqual({
				state: "ok",
			});
		}
	});

	test("says which file it is, when the server vouches for every byte", async () => {
		const body = pngBytes(10, 10);
		expect(
			await check({ body, headers: { etag: '"abc"' }, status: 206 })
		).toEqual({ etag: '"abc"', state: "ok" });
		expect(
			await check({ body, headers: { etag: 'W/"abc"' }, status: 206 })
		).toEqual({ state: "ok" });
	});

	test("a web page, a text and an SVG are dead", async () => {
		for (const [body, type] of [
			["<!doctype html><title>Holy Claude</title><p>Hello</p>", "text/html"],
			["This page does not exist here.", "text/plain"],
			['<svg xmlns="http://www.w3.org/2000/svg" width="9"/>', "image/jpeg"],
		] as const) {
			expect(
				await check({ body: text(body), headers: { "content-type": type } })
			).toEqual({
				state: "dead",
				reason: `not a picture, sent as ${type}`,
			});
		}
	});

	test("asks for the first bytes of the plain file, and for all of an empty one", async () => {
		const { send, sent } = fakeSend([{ status: 416 }, { status: 200 }]);
		expect(await checkPicture(URL_A, { resolve, send })).toEqual({
			state: "dead",
			reason: "empty file",
		});
		expect(sent.map(({ request }) => request.headers?.range)).toEqual([
			"bytes=0-63",
			undefined,
		]);
		expect(sent[0]?.request.acceptEncoding).toBe("identity");
	});

	test("404 and 410 are dead, also after a redirect", async () => {
		expect(await check({ status: 404 })).toEqual({
			state: "dead",
			reason: "HTTP 404",
		});
		const moved = { status: 301, headers: { location: "/gone.jpg" } };
		expect((await check(moved, { status: 410 })).state).toBe("dead");
	});

	test("a certificate for another name is dead", async () => {
		const error = Object.assign(new Error("Hostname does not match"), {
			code: "ERR_TLS_CERT_ALTNAME_INVALID",
		});
		expect((await failWith(error)).state).toBe("dead");
	});

	test("what may pass is not sure", async () => {
		for (const status of [401, 403, 429, 500, 503]) {
			expect((await check({ status })).state).toBe("unsure");
		}
		expect(await failWith(new Error("The operation timed out"))).toEqual({
			state: "unsure",
			reason: "The operation timed out",
		});
	});
});

test("a host with too many requests is busy, for as long as it says", async () => {
	const busy = { busy: true, reason: "HTTP 429", state: "unsure" } as const;
	expect(await check({ status: 429 })).toEqual(busy);
	expect(
		await check({ headers: { "retry-after": "30" }, status: 429 })
	).toEqual({ ...busy, waitMs: 30_000 });
	const date = { "retry-after": "Thu, 31 Dec 2026 04:00:00 GMT" };
	expect(await check({ headers: date, status: 429 })).toEqual(busy);
});

test("deadPictureChecker asks for each address once", async () => {
	const asked: string[] = [];
	const isDead = deadPictureChecker((url) => {
		asked.push(url);
		return Promise.resolve({ state: url === URL_A ? "dead" : "unsure" });
	});
	expect(await Promise.all([isDead(URL_A), isDead(URL_A)])).toEqual([
		true,
		true,
	]);
	expect(await isDead("https://cdn.example.com/b.jpg")).toBe(false);
	expect(asked).toEqual([URL_A, "https://cdn.example.com/b.jpg"]);
});
