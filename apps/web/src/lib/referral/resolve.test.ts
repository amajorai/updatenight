import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { forwardedAddress, resolveReferralCode } from "./resolve.ts";

const SERVER = "http://api.test";
const CODE = "abcdefgh";

interface Call {
	init?: RequestInit;
	url: string;
}

function fakeFetch(answer: () => Response | Promise<Response>) {
	const calls: Call[] = [];
	const fetcher = ((input: string | URL | Request, init?: RequestInit) => {
		calls.push({ url: String(input), init });
		return Promise.resolve(answer());
	}) as unknown as typeof fetch;
	return { calls, fetcher };
}

let savedServer: string | undefined;

function restoreServer(value: string | undefined) {
	if (value === undefined) {
		Reflect.deleteProperty(process.env, "NEXT_PUBLIC_SERVER_URL");
	} else {
		process.env.NEXT_PUBLIC_SERVER_URL = value;
	}
}

beforeEach(() => {
	savedServer = process.env.NEXT_PUBLIC_SERVER_URL;
	process.env.NEXT_PUBLIC_SERVER_URL = SERVER;
});

afterEach(() => {
	restoreServer(savedServer);
});

describe("resolveReferralCode", () => {
	it("asks the API for the code and passes the visitor address on", async () => {
		const api = fakeFetch(() => Response.json({ valid: true }));
		const headers = new Headers({ "x-forwarded-for": "203.0.113.7" });
		expect(await resolveReferralCode(CODE, headers, api.fetcher)).toBe(true);
		expect(api.calls).toHaveLength(1);
		expect(api.calls[0]?.url).toBe(`${SERVER}/api/referrals/resolve/${CODE}`);
		expect(api.calls[0]?.init?.headers).toEqual({
			"x-forwarded-for": "203.0.113.7",
		});
		expect(api.calls[0]?.init?.cache).toBe("no-store");
	});

	it("sends no cookie and no other header of the visitor", async () => {
		const api = fakeFetch(() => Response.json({ valid: true }));
		const headers = new Headers({
			cookie: "session=secret",
			authorization: "Bearer secret",
		});
		await resolveReferralCode(CODE, headers, api.fetcher);
		expect(api.calls[0]?.init?.headers).toEqual({});
	});

	it("says no for an unknown code", async () => {
		const api = fakeFetch(() => Response.json({ valid: false }));
		expect(await resolveReferralCode(CODE, new Headers(), api.fetcher)).toBe(
			false
		);
	});

	it("never puts a value that is not a code into the address", async () => {
		const api = fakeFetch(() => Response.json({ valid: true }));
		for (const bad of [
			"../admin",
			"abcdefgh/../../admin",
			"abcdefgh?x=1",
			"abcdefg",
			"",
		]) {
			expect(await resolveReferralCode(bad, new Headers(), api.fetcher)).toBe(
				false
			);
		}
		expect(api.calls).toHaveLength(0);
	});

	it("says no when the API limits, fails or answers something else", async () => {
		const answers: (() => Response)[] = [
			() => Response.json({ error: "Too many requests" }, { status: 429 }),
			() => new Response("oops", { status: 500 }),
			() => new Response("not json"),
			() => Response.json({ valid: "true" }),
			() => Response.json({}),
		];
		for (const answer of answers) {
			const api = fakeFetch(answer);
			expect(await resolveReferralCode(CODE, new Headers(), api.fetcher)).toBe(
				false
			);
			expect(api.calls).toHaveLength(1);
		}
	});

	it("says no when the request throws", async () => {
		const fetcher = (() =>
			Promise.reject(new Error("no route"))) as unknown as typeof fetch;
		expect(await resolveReferralCode(CODE, new Headers(), fetcher)).toBe(false);
	});

	it("says no without an API address", async () => {
		restoreServer(undefined);
		const api = fakeFetch(() => Response.json({ valid: true }));
		expect(await resolveReferralCode(CODE, new Headers(), api.fetcher)).toBe(
			false
		);
		expect(api.calls).toHaveLength(0);
	});
});

describe("forwardedAddress", () => {
	it("prefers the forwarded list and falls back to the real address", () => {
		expect(
			forwardedAddress(
				new Headers({
					"x-forwarded-for": "203.0.113.7, 10.0.0.1",
					"x-real-ip": "10.0.0.1",
				})
			)
		).toBe("203.0.113.7, 10.0.0.1");
		expect(forwardedAddress(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe(
			"198.51.100.4"
		);
		expect(forwardedAddress(new Headers())).toBeNull();
	});

	it("caps an oversized header", () => {
		const long = "1".repeat(5000);
		expect(
			forwardedAddress(new Headers({ "x-forwarded-for": long }))
		).toHaveLength(200);
	});
});
