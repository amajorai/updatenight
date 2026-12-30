/**
 * The SSRF guard's DNS checks, with node:dns/promises replaced by an
 * in-memory fake: no real lookup or connection is made.
 */
import { beforeEach, describe, expect, test } from "bun:test";
import type { LookupAddress } from "node:dns";
import {
	dnsAnswers,
	dnsCalls,
	OTHER_PUBLIC_V4,
	PUBLIC_V4,
	PUBLIC_V6,
	v4,
	v6,
} from "./guarded-fetch.fake-dns.ts";

const { resolvePinnedTarget } = await import("./guarded-fetch.ts");

beforeEach(() => {
	dnsAnswers.clear();
	dnsCalls.length = 0;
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
