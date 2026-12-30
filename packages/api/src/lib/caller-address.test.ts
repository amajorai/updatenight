import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	spyOn,
	test,
} from "bun:test";
import { savedEnv, setEnv } from "@updatenight/config/testing/saved-env";
import {
	signVisitorAddress,
	VISITOR_ADDRESS_HEADER,
	VISITOR_ADDRESS_SECRET_ENV,
} from "@updatenight/config/visitor-address";
import { forgetWebServers, noteWebServer } from "./caller-address.ts";
import { publicWriteIdentity, visitorIdentity } from "./public-writes.ts";

const SECRET = "test-only-visitor-address-secret-000000";
const OTHER_SECRET = "test-only-visitor-address-secret-111111";
const WEB_SERVER = "192.0.2.10";
const ADA = "203.0.113.7";
const NOOR = "198.51.100.4";
const TEN_MINUTES = 600_000;

const env = savedEnv(VISITOR_ADDRESS_SECRET_ENV);
const info = spyOn(console, "info").mockImplementation(() => undefined);
beforeEach(() => {
	setEnv(VISITOR_ADDRESS_SECRET_ENV, SECRET);
	forgetWebServers();
	info.mockClear();
});
afterEach(env.restore);
afterAll(() => info.mockRestore());

/** A request that reached the API without the web server. */
const direct = (address: string, claimed = address) =>
	new Headers({
		"CF-Connecting-IP": address,
		"X-Forwarded-For": `${claimed}, ${address}`,
	});

/** A request the web server made for a visitor, as Cloudflare passes it on. */
function relayed(visitor: string, signed: string | null, claimed = visitor) {
	const headers = new Headers({
		"CF-Connecting-IP": WEB_SERVER,
		"X-Forwarded-For": `${claimed}, ${visitor}, ${WEB_SERVER}`,
	});
	if (signed) {
		headers.set(VISITOR_ADDRESS_HEADER, signed);
	}
	return headers;
}
const sign = (visitor: string, now?: number) =>
	signVisitorAddress(new Headers({ "CF-Connecting-IP": visitor }), now);
const signedBy = (secret: string, visitor: string) => {
	setEnv(VISITOR_ADDRESS_SECRET_ENV, secret);
	const signed = sign(visitor);
	setEnv(VISITOR_ADDRESS_SECRET_ENV, SECRET);
	return signed;
};
const start = () => noteWebServer(relayed("192.0.2.77", sign("192.0.2.77")));

describe("who a public write is counted for", () => {
	test("a direct request counts for the address our proxy saw", () => {
		start();
		const own = publicWriteIdentity(direct(ADA));
		for (const claimed of ["192.0.2.1", "192.0.2.2", WEB_SERVER, "text"]) {
			expect(publicWriteIdentity(direct(ADA, claimed))).toBe(own);
		}
		expect(publicWriteIdentity(direct(NOOR))).not.toBe(own);
	});

	test("a direct request with a refused signature is a direct request", () => {
		start();
		const headers = direct(ADA, "192.0.2.1");
		headers.set(VISITOR_ADDRESS_HEADER, signedBy(OTHER_SECRET, NOOR) ?? "");
		expect(publicWriteIdentity(headers)).toBe(publicWriteIdentity(direct(ADA)));
	});

	test("a signed request counts for the visitor, as a direct one does", () => {
		start();
		const behind = publicWriteIdentity(relayed(ADA, sign(ADA), "192.0.2.1"));
		expect(behind).toBe(publicWriteIdentity(direct(ADA)));
		expect(behind).toBe(
			publicWriteIdentity(relayed(ADA, sign(ADA), "192.0.2.2"))
		);
		expect(visitorIdentity(relayed(ADA, sign(ADA)))).toBe(behind);
	});

	test("visitors behind the web server never share a budget", () => {
		start();
		const old = Date.now() - TEN_MINUTES;
		for (const signature of [
			(visitor: string) => sign(visitor),
			(visitor: string) => signedBy(OTHER_SECRET, visitor),
			(visitor: string) => sign(visitor, old),
			() => null,
		]) {
			const ada = publicWriteIdentity(relayed(ADA, signature(ADA)));
			const noor = publicWriteIdentity(relayed(NOOR, signature(NOOR)));
			expect(ada).not.toBe(noor);
		}
	});

	test("nor when only the API has the secret, or another one", () => {
		for (const signature of [
			() => null,
			(visitor: string) => signedBy(OTHER_SECRET, visitor),
		]) {
			expect(publicWriteIdentity(relayed(ADA, signature(ADA)))).not.toBe(
				publicWriteIdentity(relayed(NOOR, signature(NOOR)))
			);
		}
		expect(info).not.toHaveBeenCalled();
	});

	test("without the secret every request counts as before", () => {
		start();
		const signed = sign(NOOR);
		setEnv(VISITOR_ADDRESS_SECRET_ENV, undefined);
		const first = new Headers({ "X-Forwarded-For": ADA });
		for (const headers of [
			direct("192.0.2.1", ADA),
			relayed("192.0.2.1", signed, ADA),
			new Headers({ "X-Real-IP": ADA }),
		]) {
			expect(publicWriteIdentity(headers)).toBe(publicWriteIdentity(first));
		}
	});

	test("an account is counted as the account, whatever the address", () => {
		start();
		expect(publicWriteIdentity(direct(ADA), "user-1")).toBe(
			publicWriteIdentity(relayed(NOOR, sign(NOOR)), "user-1")
		);
	});

	test("a visitor whose own headers were passed on names no web server", () => {
		// No proxy between the two servers: the API reads the visitor's own
		// CF-Connecting-IP beside the signature.
		const headers = direct(ADA);
		headers.set(VISITOR_ADDRESS_HEADER, sign(ADA) ?? "");
		expect(noteWebServer(headers)).toBe(true);
		expect(publicWriteIdentity(direct(ADA, "192.0.2.1"))).toBe(
			publicWriteIdentity(direct(ADA))
		);
	});

	test("the log says once that signatures arrive, with no address", () => {
		start();
		start();
		expect(info).toHaveBeenCalledTimes(1);
		const line = String(info.mock.calls[0]?.[0]);
		expect(line).not.toContain("192.0.2");
		expect(line).not.toContain(SECRET);
	});
});
