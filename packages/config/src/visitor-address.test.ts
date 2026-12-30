import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { savedEnv, setEnv } from "./testing/saved-env.ts";
import {
	proxyAddress,
	signedVisitorAddress,
	signVisitorAddress,
	VISITOR_ADDRESS_HEADER,
	VISITOR_ADDRESS_SECRET_ENV,
	visitorAddressSigning,
} from "./visitor-address.ts";

const SECRET = "test-only-visitor-address-secret-000000";
const OTHER_SECRET = "test-only-visitor-address-secret-111111";
const NOW = Date.UTC(2026, 11, 30, 8);
const MINUTE = 60_000;
const VISITOR = "203.0.113.7";

const env = savedEnv(VISITOR_ADDRESS_SECRET_ENV);
beforeEach(() => setEnv(VISITOR_ADDRESS_SECRET_ENV, SECRET));
afterEach(env.restore);

const seen = (address: string) => new Headers({ "CF-Connecting-IP": address });
const carrying = (value: string) =>
	new Headers({ [VISITOR_ADDRESS_HEADER]: value });
function signed(address: string, now = NOW): string {
	const value = signVisitorAddress(seen(address), now);
	if (!value) {
		throw new Error("not signed");
	}
	return value;
}

describe("the signed address of a visitor", () => {
	test("comes back as it was signed, IPv4 and IPv6", () => {
		for (const address of [VISITOR, "2001:db8:12:34::1", "fe80::1%eth0"]) {
			expect(signedVisitorAddress(carrying(signed(address)), NOW)).toBe(
				address
			);
		}
	});

	test("is refused with another address, time, signature or secret", () => {
		const good = signed(VISITOR);
		const [seconds, signature] = good.split(".");
		const flipped = signature.startsWith("0") ? "1" : "0";
		for (const value of [
			`${seconds}.${signature}.198.51.100.4`,
			`${Number(seconds) + 1}.${signature}.${VISITOR}`,
			`${seconds}.${flipped}${signature.slice(1)}.${VISITOR}`,
			`${seconds}.${signature.slice(1)}.${VISITOR}`,
			`${seconds}..${VISITOR}`,
			VISITOR,
			"",
		]) {
			expect(signedVisitorAddress(carrying(value), NOW)).toBeNull();
		}
		setEnv(VISITOR_ADDRESS_SECRET_ENV, OTHER_SECRET);
		expect(signedVisitorAddress(carrying(good), NOW)).toBeNull();
	});

	test("holds for five minutes, also when the clocks differ", () => {
		const headers = carrying(signed(VISITOR));
		for (const minutes of [-4, 0, 4]) {
			const now = NOW + minutes * MINUTE;
			expect(signedVisitorAddress(headers, now)).toBe(VISITOR);
		}
		for (const minutes of [-6, 6]) {
			const now = NOW + minutes * MINUTE;
			expect(signedVisitorAddress(headers, now)).toBeNull();
		}
	});

	test("does not exist without a secret of 32 characters", () => {
		const good = signed(VISITOR);
		for (const secret of [undefined, "", "short", " ".repeat(40)]) {
			setEnv(VISITOR_ADDRESS_SECRET_ENV, secret);
			expect(visitorAddressSigning()).toBe(false);
			expect(signVisitorAddress(seen(VISITOR), NOW)).toBeNull();
			expect(signedVisitorAddress(carrying(good), NOW)).toBeNull();
		}
	});

	test("is not made up when no proxy named an address", () => {
		expect(signVisitorAddress(new Headers(), NOW)).toBeNull();
		expect(signVisitorAddress(seen("not an address"), NOW)).toBeNull();
	});

	test("never repeats what the visitor sent under its name", () => {
		const headers = seen(VISITOR);
		headers.set(VISITOR_ADDRESS_HEADER, "1.2.198.51.100.4");
		expect(signVisitorAddress(headers, NOW)).toBe(signed(VISITOR));
	});
});

describe("the address our proxy saw", () => {
	test("is Cloudflare's, else the last forwarded one, else X-Real-IP", () => {
		const headers = seen(VISITOR);
		headers.set("X-Forwarded-For", "192.0.2.1, 198.51.100.4");
		headers.set("X-Real-IP", "192.0.2.9");
		expect(proxyAddress(headers)).toBe(VISITOR);
		headers.delete("CF-Connecting-IP");
		expect(proxyAddress(headers)).toBe("198.51.100.4");
		headers.delete("X-Forwarded-For");
		expect(proxyAddress(headers)).toBe("192.0.2.9");
		expect(proxyAddress(new Headers())).toBeNull();
	});
});
