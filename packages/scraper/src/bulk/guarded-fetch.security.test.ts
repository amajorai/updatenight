/**
 * The SSRF guard's socket paths, with node:dns/promises and node:https
 * replaced by in-memory fakes: no real lookup or connection is made. The
 * workspace runs test files with --isolate, so these module mocks stay in
 * this file. The DNS checks are in guarded-fetch.dns.security.test.ts.
 */
import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { LookupAddress } from "node:dns";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { brotliCompressSync, deflateSync, gzipSync } from "node:zlib";
import {
	dnsAnswers,
	dnsCalls,
	OTHER_PUBLIC_V4,
	PUBLIC_V4,
	PUBLIC_V6,
	v4,
} from "./guarded-fetch.fake-dns.ts";

interface Reply {
	chunks?: Uint8Array[];
	error?: Error;
	headers?: Record<string, string | string[]>;
	status?: number;
}

type PinnedCallback = (
	error: Error | null,
	address: string | LookupAddress[],
	family?: number
) => void;

interface StubOptions {
	headers: Record<string, string>;
	lookup: (
		host: string,
		options: { all?: boolean },
		cb: PinnedCallback
	) => void;
	method: string;
	rejectUnauthorized?: boolean;
	servername?: string;
	signal?: AbortSignal;
}

interface Exchange {
	options: StubOptions;
	pinnedAll: string | LookupAddress[] | undefined;
	pinnedOne: { address: string | LookupAddress[]; family?: number } | undefined;
	response?: PassThrough;
	url: URL;
}

const exchanges: Exchange[] = [];
let replyFor: (url: URL) => Reply = () => ({});

function request(
	url: URL,
	options: StubOptions,
	callback: (response: PassThrough) => void
) {
	const exchange: Exchange = {
		url: new URL(url.href),
		options,
		pinnedAll: undefined,
		pinnedOne: undefined,
	};
	// Ask the socket lookup both ways a client may ask: Bun asks with all: true.
	options.lookup(url.hostname, { all: true }, (_error, address) => {
		exchange.pinnedAll = address;
	});
	options.lookup(url.hostname, {}, (_error, address, family) => {
		exchange.pinnedOne = { address, family };
	});
	exchanges.push(exchange);
	const outgoing = new EventEmitter() as EventEmitter & {
		end: () => void;
		write: () => boolean;
	};
	outgoing.write = () => true;
	outgoing.end = () => {
		queueMicrotask(() => {
			const reply = replyFor(exchange.url);
			if (reply.error) {
				outgoing.emit("error", reply.error);
				return;
			}
			const response = Object.assign(new PassThrough(), {
				statusCode: reply.status ?? 200,
				headers: reply.headers ?? {},
			});
			exchange.response = response;
			callback(response);
			for (const chunk of reply.chunks ?? []) {
				if (!response.destroyed) {
					response.write(chunk);
				}
			}
			if (!response.destroyed) {
				response.end();
			}
		});
	};
	return outgoing;
}

mock.module("node:https", () => ({ request, default: { request } }));

const { fetchPublicImage, MAX_IMAGE_BYTES, sendPinned } = await import(
	"./guarded-fetch.ts"
);

/** The first 24 bytes of a PNG: enough for the header check. */
function pngHeader(width: number, height: number): Uint8Array {
	const bytes = Buffer.alloc(33);
	bytes.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
	bytes.writeUInt32BE(13, 8);
	bytes.write("IHDR", 12, "ascii");
	bytes.writeUInt32BE(width, 16);
	bytes.writeUInt32BE(height, 20);
	bytes[24] = 8;
	bytes[25] = 2;
	return bytes;
}

function pngReply(): Reply {
	return {
		status: 200,
		headers: { "content-type": "image/png" },
		chunks: [pngHeader(1200, 630)],
	};
}

beforeEach(() => {
	dnsAnswers.clear();
	dnsCalls.length = 0;
	exchanges.length = 0;
	replyFor = () => ({});
});

describe("sendPinned: the socket and TLS", () => {
	test("the socket lookup answers only the pinned address, in both forms", async () => {
		await sendPinned(
			{ url: new URL("https://ok.example/x"), address: OTHER_PUBLIC_V4 },
			{ maxBytes: 1000, timeoutMs: 1000 }
		);
		expect(exchanges).toHaveLength(1);
		const [exchange] = exchanges;
		expect(exchange?.pinnedAll).toEqual([OTHER_PUBLIC_V4]);
		expect(exchange?.pinnedOne).toEqual({
			address: OTHER_PUBLIC_V4.address,
			family: 4,
		});
		// sendPinned itself never resolves the name again.
		expect(dnsCalls).toEqual([]);
	});

	test("certificates are verified against the host name (SNI set, no opt out)", async () => {
		await sendPinned(
			{ url: new URL("https://ok.example/x"), address: PUBLIC_V4 },
			{ maxBytes: 1000, timeoutMs: 1000 }
		);
		const options = exchanges[0]?.options;
		expect(options?.servername).toBe("ok.example");
		expect(options?.rejectUnauthorized).not.toBe(false);
		expect(options?.signal).toBeInstanceOf(AbortSignal);
		expect(exchanges[0]?.url.protocol).toBe("https:");
	});

	test("an IP literal target sends no SNI name", async () => {
		await sendPinned(
			{ url: new URL("https://[2606:4700:4700::1111]/"), address: PUBLIC_V6 },
			{ maxBytes: 1000, timeoutMs: 1000 }
		);
		expect(exchanges[0]?.options.servername).toBeUndefined();
		expect(exchanges[0]?.pinnedAll).toEqual([PUBLIC_V6]);
	});

	const tlsErrors = [
		[
			"ERR_TLS_CERT_ALTNAME_INVALID",
			"Hostname/IP does not match certificate's altnames",
		],
		["CERT_HAS_EXPIRED", "certificate has expired"],
		["DEPTH_ZERO_SELF_SIGNED_CERT", "self-signed certificate"],
		["ECONNRESET", "socket hang up"],
	] as const;
	for (const [code, message] of tlsErrors) {
		test(`a TLS or socket error (${code}) rejects the request`, async () => {
			replyFor = () => ({ error: Object.assign(new Error(message), { code }) });
			await expect(
				sendPinned(
					{ url: new URL("https://ok.example/"), address: PUBLIC_V4 },
					{ maxBytes: 1000, timeoutMs: 1000 }
				)
			).rejects.toMatchObject({ code });
		});
	}

	test("a TLS error on an image fetch is final: no retry, no plain http fallback", async () => {
		dnsAnswers.set("img.example", [[PUBLIC_V4]]);
		replyFor = () => ({
			error: Object.assign(new Error("certificate has expired"), {
				code: "CERT_HAS_EXPIRED",
			}),
		});
		await expect(
			fetchPublicImage("https://img.example/a.png")
		).rejects.toMatchObject({ code: "CERT_HAS_EXPIRED" });
		expect(exchanges).toHaveLength(1);
		expect(exchanges.every((item) => item.url.protocol === "https:")).toBe(
			true
		);
	});
});

describe("sendPinned: body caps and decoding", () => {
	const target = { url: new URL("https://ok.example/"), address: PUBLIC_V4 };

	test("a declared length over the cap is refused before reading", async () => {
		replyFor = () => ({
			headers: { "content-length": "1001" },
			chunks: [new Uint8Array(10)],
		});
		await expect(
			sendPinned(target, { maxBytes: 1000, timeoutMs: 1000 })
		).rejects.toThrow("larger than 1000 bytes");
		expect(exchanges[0]?.response?.destroyed).toBe(true);
	});

	test("a streamed body over the cap is refused and the response destroyed", async () => {
		replyFor = () => ({
			chunks: [new Uint8Array(600), new Uint8Array(600)],
		});
		await expect(
			sendPinned(target, { maxBytes: 1000, timeoutMs: 1000 })
		).rejects.toThrow("larger than 1000 bytes");
		expect(exchanges[0]?.response?.destroyed).toBe(true);
	});

	test("a body exactly at the cap is read", async () => {
		replyFor = () => ({ chunks: [new Uint8Array(400), new Uint8Array(600)] });
		const response = await sendPinned(target, {
			maxBytes: 1000,
			timeoutMs: 1000,
		});
		expect(response.body.byteLength).toBe(1000);
	});

	const bombs = [
		["gzip", gzipSync],
		["x-gzip", gzipSync],
		["deflate", deflateSync],
		["br", brotliCompressSync],
	] as const;
	for (const [encoding, compress] of bombs) {
		test(`a ${encoding} bomb that inflates past the cap is refused`, async () => {
			const inflated = new Uint8Array(MAX_IMAGE_BYTES + 1024 * 1024);
			const packed = compress(inflated);
			expect(packed.byteLength).toBeLessThan(MAX_IMAGE_BYTES);
			replyFor = () => ({
				headers: { "content-encoding": encoding },
				chunks: [packed],
			});
			await expect(
				sendPinned(target, { maxBytes: MAX_IMAGE_BYTES, timeoutMs: 1000 })
			).rejects.toThrow();
		});
	}

	test("a small gzip body is decoded and its encoding headers dropped", async () => {
		const text = "x".repeat(5000);
		replyFor = () => ({
			headers: {
				"content-encoding": "gzip",
				"content-length": "40",
				"content-type": "text/plain",
				"set-cookie": ["a=1", "b=2"],
				vary: ["accept", "origin"],
			},
			chunks: [gzipSync(Buffer.from(text))],
		});
		const response = await sendPinned(target, {
			maxBytes: 10_000,
			timeoutMs: 1000,
		});
		expect(Buffer.from(response.body).toString()).toBe(text);
		expect(response.headers["content-encoding"]).toBeUndefined();
		expect(response.headers["content-length"]).toBeUndefined();
		expect(response.headers["set-cookie"]).toBe("a=1\nb=2");
		expect(response.headers.vary).toBe("accept, origin");
	});

	test("an unknown content encoding is refused", async () => {
		replyFor = () => ({
			headers: { "content-encoding": "zstd" },
			chunks: [new Uint8Array(10)],
		});
		await expect(
			sendPinned(target, { maxBytes: 1000, timeoutMs: 1000 })
		).rejects.toThrow("Unsupported content encoding");
	});
});

describe("fetchPublicImage: redirects through the real guard", () => {
	beforeEach(() => {
		dnsAnswers.set("img.example", [[PUBLIC_V4]]);
	});

	test("a public image is fetched on the pinned address", async () => {
		replyFor = () => pngReply();
		const image = await fetchPublicImage("https://img.example/a.png");
		expect(image.contentType).toBe("image/png");
		expect(image.size).toMatchObject({ width: 1200, height: 630 });
		expect(exchanges[0]?.pinnedAll).toEqual([PUBLIC_V4]);
	});

	const privateHops = [
		"https://127.0.0.1/a.png",
		"https://[::1]/a.png",
		"https://[::ffff:169.254.169.254]/latest/meta-data/",
		"https://169.254.169.254/latest/meta-data/",
		"//10.0.0.1/a.png",
		"http://img.example/a.png",
		"https://localhost/a.png",
		"https://inside.example/a.png",
	];
	for (const location of privateHops) {
		test(`a redirect to ${location} is refused without connecting`, async () => {
			dnsAnswers.set("inside.example", [[v4("192.168.1.10")]]);
			replyFor = () => ({ status: 302, headers: { location } });
			await expect(
				fetchPublicImage("https://img.example/a.png")
			).rejects.toThrow();
			expect(exchanges).toHaveLength(1);
		});
	}

	test("a redirect to a host that rebinds to loopback is refused", async () => {
		dnsAnswers.set("cdn.example", [[PUBLIC_V4], [v4("127.0.0.1")]]);
		replyFor = (url) =>
			url.hostname === "img.example"
				? { status: 301, headers: { location: "https://cdn.example/a.png" } }
				: pngReply();
		await expect(
			fetchPublicImage("https://img.example/a.png")
		).rejects.toThrow();
		expect(exchanges).toHaveLength(1);
	});

	test("each hop is resolved again and pinned to its own checked address", async () => {
		dnsAnswers.set("cdn.example", [[OTHER_PUBLIC_V4]]);
		replyFor = (url) =>
			url.hostname === "img.example"
				? { status: 302, headers: { location: "https://cdn.example/b.png" } }
				: pngReply();
		const image = await fetchPublicImage("https://img.example/a.png");
		expect(image.url).toBe("https://cdn.example/b.png");
		expect(exchanges.map((item) => item.pinnedAll)).toEqual([
			[PUBLIC_V4],
			[OTHER_PUBLIC_V4],
		]);
	});

	test("more than four redirects are refused", async () => {
		let hop = 0;
		replyFor = () => {
			hop += 1;
			return { status: 302, headers: { location: `/hop-${hop}.png` } };
		};
		await expect(fetchPublicImage("https://img.example/a.png")).rejects.toThrow(
			"redirect limit"
		);
		expect(exchanges).toHaveLength(5);
	});

	test("a redirect without a location is refused", async () => {
		replyFor = () => ({ status: 302 });
		await expect(fetchPublicImage("https://img.example/a.png")).rejects.toThrow(
			"redirect"
		);
	});

	test("SVG and bodies that are not the image they claim are refused", async () => {
		replyFor = () => ({
			headers: { "content-type": "image/svg+xml" },
			chunks: [Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")],
		});
		await expect(fetchPublicImage("https://img.example/a.svg")).rejects.toThrow(
			"Not a supported image type"
		);
		replyFor = () => ({
			headers: { "content-type": "image/png" },
			chunks: [Buffer.from("<html>not a picture, just a page padded</html>")],
		});
		await expect(fetchPublicImage("https://img.example/a.png")).rejects.toThrow(
			"header could not be read"
		);
	});
});
