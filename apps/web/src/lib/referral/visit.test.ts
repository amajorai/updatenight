import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { NextRequest, NextResponse } from "next/server";
import { applyReferralInvite, applyReferralQuery } from "./visit.ts";

const SERVER = "http://api.test";
const KNOWN = "abcdefgh";
const UNKNOWN = "mnpqrstu";

interface SetCookie {
	name: string;
	options: Record<string, unknown>;
	value: string;
}

function visit(
	url: string,
	{ cookie, method = "GET" }: { cookie?: string; method?: string } = {}
) {
	const written: SetCookie[] = [];
	const request = {
		method,
		nextUrl: new URL(url, "http://web.test"),
		headers: new Headers({ "x-forwarded-for": "203.0.113.7" }),
		cookies: {
			get: (name: string) =>
				name === "un_ref" && cookie !== undefined
					? { name, value: cookie }
					: undefined,
		},
	} as unknown as NextRequest;
	const response = {
		cookies: {
			set: (name: string, value: string, options: Record<string, unknown>) => {
				written.push({ name, value, options });
			},
		},
	} as unknown as NextResponse;
	return { request, response, written };
}

const realFetch = globalThis.fetch;
let savedServer: string | undefined;
let lookups: string[] = [];

beforeEach(() => {
	savedServer = process.env.NEXT_PUBLIC_SERVER_URL;
	process.env.NEXT_PUBLIC_SERVER_URL = SERVER;
	lookups = [];
	// Stands in for the API: it knows one code. Nothing leaves the process.
	globalThis.fetch = ((input: string | URL | Request) => {
		const url = String(input);
		lookups.push(url);
		return Promise.resolve(
			Response.json({ valid: url.endsWith(`/resolve/${KNOWN}`) })
		);
	}) as unknown as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
	if (savedServer === undefined) {
		Reflect.deleteProperty(process.env, "NEXT_PUBLIC_SERVER_URL");
	} else {
		process.env.NEXT_PUBLIC_SERVER_URL = savedServer;
	}
});

describe("?ref= on a page", () => {
	it("sets the cookie for a code that exists, marked as a share", async () => {
		const { request, response, written } = visit(`/tools/harbor?ref=${KNOWN}`);
		await applyReferralQuery(request, response);
		expect(lookups).toEqual([`${SERVER}/api/referrals/resolve/${KNOWN}`]);
		expect(written).toHaveLength(1);
		expect(written[0]?.name).toBe("un_ref");
		expect(written[0]?.value).toBe(`${KNOWN}.share`);
		expect(written[0]?.options).toMatchObject({
			httpOnly: true,
			sameSite: "lax",
			path: "/",
			maxAge: 5_184_000,
		});
	});

	it("sets nothing for a code nobody owns", async () => {
		const { request, response, written } = visit(`/?ref=${UNKNOWN}`);
		await applyReferralQuery(request, response);
		expect(lookups).toHaveLength(1);
		expect(written).toEqual([]);
	});

	it("keeps the first code and asks nothing", async () => {
		const { request, response, written } = visit(`/?ref=${KNOWN}`, {
			cookie: UNKNOWN,
		});
		await applyReferralQuery(request, response);
		expect(lookups).toEqual([]);
		expect(written).toEqual([]);
	});

	it("notes a badge as the source without a lookup", async () => {
		const { request, response, written } = visit("/?ref=badge-harbor-mcp");
		await applyReferralQuery(request, response);
		expect(lookups).toEqual([]);
		expect(written.map((cookie) => cookie.value)).toEqual(["badge-harbor-mcp"]);
	});

	it("does nothing without a ref, for a malformed ref or for another method", async () => {
		for (const [url, method] of [
			["/tools", "GET"],
			["/?ref=", "GET"],
			["/?ref=abcdefgh%0d%0aSet-Cookie:x=1", "GET"],
			["/?ref=../../admin", "GET"],
			[`/?ref=${KNOWN}`, "POST"],
			[`/?ref=${KNOWN}`, "HEAD"],
		] as const) {
			const { request, response, written } = visit(url, { method });
			await applyReferralQuery(request, response);
			expect(written).toEqual([]);
		}
		expect(lookups).toEqual([]);
	});

	it("leaves the invite route to its own handler", async () => {
		const { request, response, written } = visit(`/r/${UNKNOWN}?ref=${KNOWN}`);
		await applyReferralQuery(request, response);
		expect(lookups).toEqual([]);
		expect(written).toEqual([]);
	});

	it("lets the page load when the cookie cannot be read or written", async () => {
		const broken = visit(`/?ref=${KNOWN}`);
		Reflect.set(broken.request, "cookies", {
			get: () => {
				throw new Error("cookie jar is broken");
			},
		});
		await applyReferralQuery(broken.request, broken.response);
		expect(broken.written).toEqual([]);

		const readOnly = visit(`/?ref=${KNOWN}`);
		Reflect.set(readOnly.response, "cookies", {
			set: () => {
				throw new Error("headers were sent");
			},
		});
		await applyReferralQuery(readOnly.request, readOnly.response);
		await applyReferralInvite(readOnly.request, readOnly.response, KNOWN);
	});
});

describe("the invite link /r/<code>", () => {
	it("sets the cookie for a code that exists, as an invite", async () => {
		const { request, response, written } = visit(`/r/${KNOWN}`);
		await applyReferralInvite(request, response, KNOWN);
		expect(written.map((cookie) => cookie.value)).toEqual([KNOWN]);
	});

	it("sets nothing for an unknown or malformed code", async () => {
		for (const code of [UNKNOWN, "abc", "badge-harbor-mcp", "abcdefgh.share"]) {
			const { request, response, written } = visit("/r/x");
			await applyReferralInvite(request, response, code);
			expect(written).toEqual([]);
		}
		// Only the well-formed code cost a lookup.
		expect(lookups).toEqual([`${SERVER}/api/referrals/resolve/${UNKNOWN}`]);
	});

	it("does not replace a code the browser already holds", async () => {
		const { request, response, written } = visit(`/r/${KNOWN}`, {
			cookie: `${UNKNOWN}.share`,
		});
		await applyReferralInvite(request, response, KNOWN);
		expect(lookups).toEqual([]);
		expect(written).toEqual([]);
	});
});
