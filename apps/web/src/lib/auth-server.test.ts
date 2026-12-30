import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";

const MEMBER = { session: { id: "s1" }, user: { email: "a@b.c", id: "u1" } };
const COOKIE = "theme=dark; __Secure-better-auth.session_token=abc";

let cookie: string | null = COOKIE;
let answer: () => Promise<Response>;
let asked: string[] = [];

mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({
	headers: () => Promise.resolve(new Headers(cookie ? { cookie } : {})),
}));

const { getServerSession } = await import("./auth-server.ts");
const { getSessionIfKnown } = await import("./session-if-known.ts");

const realFetch = globalThis.fetch;

beforeEach(() => {
	cookie = COOKIE;
	asked = [];
	answer = () => Promise.resolve(Response.json(MEMBER));
	globalThis.fetch = ((url: string | URL | Request) => {
		asked.push(String(url));
		return answer();
	}) as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
});

const FAILURES: Record<string, () => Promise<Response>> = {
	"an error answer": () => Promise.resolve(new Response("", { status: 500 })),
	"no connection": () => Promise.reject(new TypeError("fetch failed")),
	"too many requests": () => Promise.resolve(new Response("", { status: 429 })),
};

describe("getServerSession", () => {
	it("gives the member of the session", async () => {
		expect((await getServerSession())?.user.id).toBe("u1");
		expect(asked).toHaveLength(1);
		expect(asked[0]).toEndWith("/api/auth/get-session");
	});

	it("is null for a session that ended", async () => {
		answer = () => Promise.resolve(Response.json(null));
		expect(await getServerSession()).toBeNull();
	});

	it("does not ask about a visitor, so a failing API cannot stop them", async () => {
		answer = FAILURES["no connection"];
		for (const none of [null, "theme=dark"]) {
			cookie = none;
			expect(await getServerSession()).toBeNull();
		}
		expect(asked).toEqual([]);
	});

	for (const [name, failure] of Object.entries(FAILURES)) {
		it(`throws after ${name}, and never says signed out`, async () => {
			answer = failure;
			await expect(getServerSession()).rejects.toThrow();
		});

		it(`keeps a page for everyone open after ${name}`, async () => {
			answer = failure;
			expect(await getSessionIfKnown()).toBeNull();
		});
	}
});
