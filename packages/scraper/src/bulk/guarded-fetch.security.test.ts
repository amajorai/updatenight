/**
 * The SSRF guard's DNS and socket paths, with node:dns/promises and
 * node:https replaced by in-memory fakes: no real lookup or connection is
 * made. The workspace runs test files with --isolate, so these module mocks
 * stay in this file.
 */
import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { LookupAddress } from "node:dns";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { brotliCompressSync, deflateSync, gzipSync } from "node:zlib";

type DnsAnswer = LookupAddress[] | Error;

/** Answers per host name, used in order; the last one repeats. */
const dnsAnswers = new Map<string, DnsAnswer[]>();
const dnsCalls: { host: string; options: unknown }[] = [];

function lookup(host: string, options?: unknown): Promise<LookupAddress[]> {
	dnsCalls.push({ host, options });
	const queue = dnsAnswers.get(host);
	const answer = queue && queue.length > 1 ? queue.shift() : queue?.[0];
	if (!answer) {
		const error = Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), {
			code: "ENOTFOUND",
		});
		return Promise.reject(error);
	}
	if (answer instanceof Error) {
		return Promise.reject(answer);
	}
	return Promise.resolve(answer);
}

mock.module("node:dns/promises", () => ({ lookup, default: { lookup } }));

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

const { fetchPublicImage, MAX_IMAGE_BYTES, resolvePinnedTarget, sendPinned } =
	await import("./guarded-fetch.ts");

const PUBLIC_V4: LookupAddress = { address: "93.184.216.34", family: 4 };
const OTHER_PUBLIC_V4: LookupAddress = { address: "93.184.216.35", family: 4 };
const PUBLIC_V6: LookupAddress = { address: "2606:4700:4700::1111", family: 6 };

function v4(address: string): LookupAddress {
	return { address, family: 4 };
}

function v6(address: string): LookupAddress {
	return { address, family: 6 };
}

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

/** Private, loopback, link-local, metadata and other non-public answers. */
const NON_PUBLIC_ANSWERS: [string, LookupAddress][] = [
	["IPv4 loopback", v4("127.0.0.1")],
	["IPv4 loopback, not .1", v4("127.10.20.30")],
	["unspecified IPv4", v4("0.0.0.0")],
	["RFC 1918 10/8", v4("10.0.0.5")],
	["RFC 1918 172.16/12", v4("172.31.255.1")],
	["RFC 1918 192.168/16", v4("192.168.1.1")],
	["carrier grade NAT", v4("100.64.0.1")],
	["link-local and cloud metadata", v4("169.254.169.254")],
	["benchmarking 198.18/15", v4("198.19.0.1")],
	["multicast", v4("224.0.0.251")],
	["broadcast", v4("255.255.255.255")],
	["IPv6 loopback", v6("::1")],
	["IPv6 unspecified", v6("::")],
	["IPv6 link-local", v6("fe80::1")],
	["IPv6 unique local", v6("fd00::1")],
	["AWS IPv6 metadata", v6("fd00:ec2::254")],
	["IPv6 site-local", v6("fec0::1")],
	["IPv6 multicast", v6("ff02::1")],
	["IPv4-mapped loopback", v6("::ffff:127.0.0.1")],
	["IPv4-mapped metadata", v6("::ffff:169.254.169.254")],
	["IPv4-mapped in hex", v6("::ffff:a9fe:a9fe")],
	["IPv4-compatible loopback", v6("::127.0.0.1")],
	["NAT64 of the metadata address", v6("64:ff9b::a9fe:a9fe")],
	["6to4 of the metadata address", v6("2002:a9fe:a9fe::1")],
	["Teredo", v6("2001:0:4136:e378:8000:63bf:3fff:fdd2")],
	["IPv6 documentation", v6("2001:db8::1")],
];

describe("resolvePinnedTarget: DNS answers", () => {
	for (const [name, answer] of NON_PUBLIC_ANSWERS) {
		test(`refuses a host that resolves to ${name} (${answer.address})`, async () => {
			dnsAnswers.set("evil.example", [[answer]]);
			await expect(
				resolvePinnedTarget("https://evil.example/")
			).rejects.toThrow("public");
		});
	}

	test("refuses a host when any one of its answers is private", async () => {
		dnsAnswers.set("mixed.example", [
			[PUBLIC_V4, v4("10.0.0.1")],
			[PUBLIC_V4, v4("10.0.0.1")],
		]);
		await expect(resolvePinnedTarget("https://mixed.example/")).rejects.toThrow(
			"public"
		);
	});

	test("asks DNS for every address, verbatim, and pins a checked public one", async () => {
		dnsAnswers.set("ok.example", [[PUBLIC_V4, PUBLIC_V6]]);
		const target = await resolvePinnedTarget("https://ok.example/a?b=1#frag");
		expect(target.address).toEqual(PUBLIC_V4);
		expect(target.url.href).toBe("https://ok.example/a?b=1");
		for (const call of dnsCalls) {
			expect(call.host).toBe("ok.example");
			expect(call.options).toEqual({ all: true, verbatim: true });
		}
	});

	test("accepts a host that only has a public IPv6 answer", async () => {
		dnsAnswers.set("v6.example", [[PUBLIC_V6]]);
		const target = await resolvePinnedTarget("https://v6.example/");
		expect(target.address).toEqual(PUBLIC_V6);
	});

	test("DNS rebinding: a private second answer after a public first one is refused", async () => {
		dnsAnswers.set("rebind.example", [[PUBLIC_V4], [v4("127.0.0.1")]]);
		await expect(
			resolvePinnedTarget("https://rebind.example/")
		).rejects.toThrow();
		expect(dnsCalls.map((call) => call.host)).toEqual([
			"rebind.example",
			"rebind.example",
		]);
	});

	test("DNS rebinding to IPv4-mapped metadata on the second answer is refused", async () => {
		dnsAnswers.set("rebind6.example", [
			[PUBLIC_V6],
			[PUBLIC_V6, v6("::ffff:169.254.169.254")],
		]);
		await expect(
			resolvePinnedTarget("https://rebind6.example/")
		).rejects.toThrow();
	});

	test("the pinned address comes from the answer that was checked last", async () => {
		dnsAnswers.set("moving.example", [[PUBLIC_V4], [OTHER_PUBLIC_V4]]);
		const target = await resolvePinnedTarget("https://moving.example/");
		expect(target.address).toEqual(OTHER_PUBLIC_V4);
	});

	test("an empty second answer is refused, not pinned to nothing", async () => {
		dnsAnswers.set("gone.example", [[PUBLIC_V4], []]);
		await expect(resolvePinnedTarget("https://gone.example/")).rejects.toThrow(
			"could not be resolved"
		);
	});

	test("a failed or empty lookup is refused", async () => {
		await expect(
			resolvePinnedTarget("https://nxdomain.example/")
		).rejects.toThrow("could not be resolved");
		dnsAnswers.set("empty.example", [[]]);
		await expect(resolvePinnedTarget("https://empty.example/")).rejects.toThrow(
			"public"
		);
	});
});

describe("resolvePinnedTarget: URLs refused before any lookup", () => {
	const refused = [
		"https://127.0.0.1/",
		"https://127.1/",
		"https://2130706433/",
		"https://0x7f000001/",
		"https://017700000001/",
		"https://169.254.169.254/latest/meta-data/",
		"https://0251.0376.0251.0376/",
		"https://0.0.0.0/",
		"https://[::1]/",
		"https://[::]/",
		"https://[::ffff:127.0.0.1]/",
		"https://[::ffff:169.254.169.254]/",
		"https://[::ffff:7f00:1]/",
		"https://[0:0:0:0:0:ffff:a9fe:a9fe]/",
		"https://[fe80::1]/",
		"https://[fd00:ec2::254]/",
		"https://[64:ff9b::a9fe:a9fe]/",
		"https://localhost/",
		"https://localhost./",
		"https://LOCALHOST/",
		"https://api.localhost/",
		"https://printer.local/",
		"https://metadata.google.internal/",
		"https://site.test/",
		"http://example.com/",
		"https://example.com:8443/",
		"https://user:pass@example.com/",
		"file:///etc/passwd",
		"not a url",
	];
	for (const url of refused) {
		test(`refuses ${url}`, async () => {
			await expect(resolvePinnedTarget(url)).rejects.toThrow();
			expect(dnsCalls).toEqual([]);
		});
	}

	test("pins a public IP literal without asking DNS", async () => {
		const target = await resolvePinnedTarget("https://[2606:4700:4700::1111]/");
		expect(target.address).toEqual(PUBLIC_V6);
		expect(dnsCalls).toEqual([]);
	});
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
