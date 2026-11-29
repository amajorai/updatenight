import { describe, expect, test } from "bun:test";
import {
	fetchPublicImage,
	type GuardedRequest,
	type GuardedResponse,
	MAX_IMAGE_BYTES,
	type PinnedTarget,
	resolvePinnedTarget,
} from "./guarded-fetch.ts";

// IP literals only: the real guard runs and no DNS lookup is made.
const PUBLIC_V4 = "93.184.215.14";

function gifBytes(width: number, height: number): Uint8Array {
	// imageSize wants at least 24 bytes of header.
	const bytes = new Uint8Array(32);
	bytes.set(new TextEncoder().encode("GIF89a"));
	const view = new DataView(bytes.buffer);
	view.setUint16(6, width, true);
	view.setUint16(8, height, true);
	return bytes;
}

function fixtureResolve(value: string): Promise<PinnedTarget> {
	const url = new URL(value);
	return Promise.resolve({
		url,
		address: { address: PUBLIC_V4, family: 4 },
	});
}

function scriptedSend(answers: Partial<GuardedResponse>[]) {
	const sent: Array<{ request: GuardedRequest; url: string }> = [];
	const send = (
		target: PinnedTarget,
		request: GuardedRequest
	): Promise<GuardedResponse> => {
		sent.push({ url: target.url.href, request });
		const answer = answers[sent.length - 1] ?? {};
		return Promise.resolve({
			status: 200,
			headers: {},
			body: new Uint8Array(),
			url: target.url.href,
			...answer,
		});
	};
	return { send, sent };
}

describe("pinned targets", () => {
	test("a public IPv4 literal is pinned to itself", async () => {
		const target = await resolvePinnedTarget(`https://${PUBLIC_V4}/a.png`);
		expect(target.address).toEqual({ address: PUBLIC_V4, family: 4 });
		expect(target.url.href).toBe(`https://${PUBLIC_V4}/a.png`);
	});

	test("a public IPv6 literal loses its brackets in the pinned address", async () => {
		const target = await resolvePinnedTarget(
			"https://[2606:4700:4700::1111]/a.png"
		);
		expect(target.address).toEqual({
			address: "2606:4700:4700::1111",
			family: 6,
		});
	});

	test("private, loopback, metadata and non https targets are refused", async () => {
		for (const url of [
			"https://127.0.0.1/a.png",
			"https://10.0.0.5/a.png",
			"https://169.254.169.254/latest/meta-data",
			"https://[::1]/a.png",
			"https://localhost/a.png",
			"https://printer.local/a.png",
			`http://${PUBLIC_V4}/a.png`,
			`https://${PUBLIC_V4}:8443/a.png`,
			`https://user:pass@${PUBLIC_V4}/a.png`,
		]) {
			await expect(resolvePinnedTarget(url)).rejects.toThrow();
		}
	});
});

describe("public image fetch", () => {
	test("asks for an image within the size cap and names it by its real type", async () => {
		const { send, sent } = scriptedSend([
			{
				headers: { "content-type": "image/png; charset=binary" },
				body: gifBytes(640, 360),
			},
		]);
		const image = await fetchPublicImage("https://cdn.example.com/a.png", {
			resolve: fixtureResolve,
			send,
		});
		expect(image.contentType).toBe("image/gif");
		expect(image.size).toEqual({ type: "gif", width: 640, height: 360 });
		expect(sent[0]?.request.maxBytes).toBe(MAX_IMAGE_BYTES);
		expect(sent[0]?.request.headers?.accept).toStartWith("image/webp");
	});

	test("resolves a relative redirect against the current hop", async () => {
		const { send, sent } = scriptedSend([
			{ status: 307, headers: { location: "/img/b.gif" } },
			{ headers: { "content-type": "image/gif" }, body: gifBytes(800, 400) },
		]);
		const image = await fetchPublicImage("https://cdn.example.com/a/a.gif", {
			resolve: fixtureResolve,
			send,
		});
		expect(sent.map((call) => call.url)).toEqual([
			"https://cdn.example.com/a/a.gif",
			"https://cdn.example.com/img/b.gif",
		]);
		expect(image.url).toBe("https://cdn.example.com/img/b.gif");
	});

	test("stops after four redirects", async () => {
		const hop = { status: 302, headers: { location: "/next" } };
		const { send, sent } = scriptedSend([hop, hop, hop, hop, hop, hop]);
		await expect(
			fetchPublicImage("https://cdn.example.com/a.gif", {
				resolve: fixtureResolve,
				send,
			})
		).rejects.toThrow("Image redirect limit reached");
		expect(sent).toHaveLength(5);
	});

	test("a redirect without a location is an error", async () => {
		const { send } = scriptedSend([{ status: 301 }]);
		await expect(
			fetchPublicImage("https://cdn.example.com/a.gif", {
				resolve: fixtureResolve,
				send,
			})
		).rejects.toThrow("Image redirect limit reached");
	});

	test("an error status, a missing type and an unreadable header are refused", async () => {
		const cases: [Partial<GuardedResponse>, string][] = [
			[{ status: 404 }, "Image returned HTTP 404"],
			[{ status: 500 }, "Image returned HTTP 500"],
			[{ body: gifBytes(10, 10) }, "Not a supported image type (none)"],
			[
				{
					headers: { "content-type": "image/gif" },
					body: new Uint8Array([1, 2, 3]),
				},
				"Image header could not be read",
			],
		];
		for (const [answer, message] of cases) {
			const { send } = scriptedSend([answer]);
			await expect(
				fetchPublicImage("https://cdn.example.com/a.gif", {
					resolve: fixtureResolve,
					send,
				})
			).rejects.toThrow(message);
		}
	});
});
