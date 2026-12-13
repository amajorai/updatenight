import { describe, expect, it } from "bun:test";
import { clientAddress, clientNetwork } from "./client-address.ts";

const of = (headers: Record<string, string>) =>
	clientAddress(new Headers(headers));
const networkOf = (address: string) =>
	clientNetwork(new Headers({ "CF-Connecting-IP": address }));

describe("the address a request is counted for", () => {
	it("is the one Cloudflare names, whatever else the request says", () => {
		expect(
			of({
				"CF-Connecting-IP": "3.3.3.3",
				"X-Forwarded-For": "1.1.1.1, 2.2.2.2",
				"X-Real-IP": "4.4.4.4",
			})
		).toBe("3.3.3.3");
	});

	it("is the last forwarded value without Cloudflare: the one our own proxy wrote", () => {
		expect(of({ "X-Forwarded-For": "1.1.1.1, 2.2.2.2" })).toBe("2.2.2.2");
		expect(of({ "X-Forwarded-For": " 2.2.2.2 " })).toBe("2.2.2.2");
		// The text in front is the caller's own and changes nothing.
		expect(of({ "X-Forwarded-For": "anything at all, 2.2.2.2" })).toBe(
			of({ "X-Forwarded-For": "9.9.9.9, 2.2.2.2" })
		);
	});

	it("falls back to the proxy's own header, then to one shared name", () => {
		expect(of({ "X-Real-IP": "4.4.4.4" })).toBe("4.4.4.4");
		expect(of({ "X-Forwarded-For": "1.1.1.1, ", "X-Real-IP": "4.4.4.4" })).toBe(
			"4.4.4.4"
		);
		expect(of({ "CF-Connecting-IP": "  " })).toBe("unknown");
		expect(of({})).toBe("unknown");
	});

	it("is the /64 of an IPv6 address, which one caller owns whole", () => {
		const first = of({ "CF-Connecting-IP": "2001:db8:12:34::1" });
		expect(first).toBe("2001:db8:12:34::/64");
		// Every address of the block is the same caller, however it is written.
		for (const address of [
			"2001:db8:12:34:ffff:ffff:ffff:ffff",
			"2001:0db8:0012:0034:0000:0000:0000:0002",
			"2001:DB8:12:34:a:b:c:d",
			"2001:db8:12:34:1::",
			"2001:db8:12:34::203.0.113.9",
			"2001:db8:12:34::1%eth0",
		]) {
			expect(of({ "CF-Connecting-IP": address })).toBe(first);
			expect(of({ "X-Forwarded-For": `1.1.1.1, ${address}` })).toBe(first);
		}
		// Another /64 is another caller.
		for (const address of [
			"2001:db8:12:35::1",
			"2001:db8:13:34::1",
			"2001:db9:12:34::1",
			"2002:db8:12:34::1",
		]) {
			expect(of({ "CF-Connecting-IP": address })).not.toBe(first);
		}
	});

	it("fills in the groups a short IPv6 address leaves out", () => {
		expect(of({ "CF-Connecting-IP": "::1" })).toBe("0:0:0:0::/64");
		expect(of({ "CF-Connecting-IP": "::" })).toBe("0:0:0:0::/64");
		expect(of({ "CF-Connecting-IP": "2001:db8::" })).toBe("2001:db8:0:0::/64");
		expect(of({ "CF-Connecting-IP": "2001:db8::5:6:7:8:9" })).toBe(
			"2001:db8:0:5::/64"
		);
		expect(of({ "CF-Connecting-IP": "fe80::1:2:3:4" })).toBe("fe80:0:0:0::/64");
	});

	it("keeps the IPv4 address of a caller that arrives wrapped in IPv6", () => {
		for (const address of [
			"::ffff:203.0.113.7",
			"::FFFF:203.0.113.7",
			"0:0:0:0:0:ffff:203.0.113.7",
			"::ffff:cb00:7107",
			"0000:0000:0000:0000:0000:ffff:cb00:7107",
		]) {
			expect(of({ "CF-Connecting-IP": address })).toBe("203.0.113.7");
		}
		// The same visitor has one budget on both ways in.
		expect(of({ "CF-Connecting-IP": "::ffff:203.0.113.7" })).toBe(
			of({ "CF-Connecting-IP": "203.0.113.7" })
		);
	});

	it("leaves an IPv4 address and anything that is no address as it is", () => {
		for (const address of [
			"203.0.113.7",
			"203.0.113.7:4310",
			"[2001:db8::1]:4310",
			"2001:db8:::1",
			"2001:db8::1::2",
			"1:2:3:4:5:6:7:8:9",
			"1:2:3:4:5:6:7",
			"2001:db8::12345",
			"2001:db8::g",
			"1:2:3:4:5:6:7::8",
			"::203.0.113.999",
			"not an address",
		]) {
			expect(of({ "CF-Connecting-IP": address })).toBe(address);
		}
	});

	it("never grows past 200 characters", () => {
		expect(of({ "CF-Connecting-IP": "a".repeat(500) })).toHaveLength(200);
		expect(
			of({ "X-Forwarded-For": `1.1.1.1, ${"b".repeat(500)}` })
		).toHaveLength(200);
	});
});

describe("the wider network a request is counted for as well", () => {
	it("is the /48 of an IPv6 address: every /64 one site was handed", () => {
		const first = networkOf("2001:db8:12:34::1");
		expect(first).toBe("2001:db8:12::/48");
		for (const address of [
			"2001:db8:12:35::1",
			"2001:db8:12:ffff:a:b:c:d",
			"2001:0db8:0012:0000:0000:0000:0000:0002",
			"2001:DB8:12::",
			"2001:db8:12:9::203.0.113.9",
			"2001:db8:12:7::1%eth0",
		]) {
			expect(networkOf(address)).toBe(first);
		}
		// Another /48 is another network.
		for (const address of [
			"2001:db8:13:34::1",
			"2001:db9:12:34::1",
			"2002:db8:12:34::1",
		]) {
			expect(networkOf(address)).not.toBe(first);
		}
		expect(networkOf("::1")).toBe("0:0:0::/48");
	});

	it("reads the same header as the address: the caller cannot write it", () => {
		expect(
			clientNetwork(
				new Headers({
					"CF-Connecting-IP": "2001:db8:12:34::1",
					"X-Forwarded-For": "2001:db8:99::1, 2001:db8:98::1",
				})
			)
		).toBe("2001:db8:12::/48");
		expect(
			clientNetwork(
				new Headers({ "X-Forwarded-For": "2001:db8:99::1, 2001:db8:98:1::1" })
			)
		).toBe("2001:db8:98::/48");
	});

	it("is nothing for IPv4, also wrapped in IPv6, and for no address", () => {
		for (const address of [
			"203.0.113.7",
			"::ffff:203.0.113.7",
			"0:0:0:0:0:ffff:cb00:7107",
			"2001:db8:::1",
			"not an address",
		]) {
			expect(networkOf(address)).toBeNull();
		}
		expect(clientNetwork(new Headers())).toBeNull();
	});
});
