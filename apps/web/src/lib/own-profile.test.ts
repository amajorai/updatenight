import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

const MEMBER = { session: { id: "s1" }, user: { email: "a@b.c", id: "u1" } };
const COOKIE = "__Secure-better-auth.session_token=abc";

let cookie: string | null = COOKIE;
let profile: () => Response;
let asked: string[] = [];

mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({
	headers: () => Promise.resolve(new Headers(cookie ? { cookie } : {})),
}));

const { needsPublicProfile } = await import("./own-profile.ts");

const realFetch = globalThis.fetch;

beforeEach(() => {
	cookie = COOKIE;
	asked = [];
	profile = () => Response.json({ profile: null, projects: [] });
	globalThis.fetch = ((url: string | URL | Request) => {
		asked.push(String(url));
		return Promise.resolve(
			String(url).endsWith("/get-session") ? Response.json(MEMBER) : profile()
		);
	}) as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
});

describe("needsPublicProfile", () => {
	it("is true for a visitor, without asking the API", async () => {
		cookie = null;
		expect(await needsPublicProfile()).toBe(true);
		expect(asked).toEqual([]);
	});

	it("is true for a member without a profile or with a hidden one", async () => {
		expect(await needsPublicProfile()).toBe(true);
		profile = () => Response.json({ profile: { isPublic: false } });
		expect(await needsPublicProfile()).toBe(true);
	});

	it("is false for a member with a public profile", async () => {
		profile = () => Response.json({ profile: { isPublic: true } });
		expect(await needsPublicProfile()).toBe(false);
	});

	it("is false when the profile could not be read", async () => {
		profile = () => new Response("", { status: 500 });
		expect(await needsPublicProfile()).toBe(false);
	});
});
