import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { NextRequest } from "next/server";
import { WELCOME_ACCOUNT_PATH, WELCOME_COOKIE } from "@/src/lib/welcome";
import { POST } from "./route";

const SERVER = "http://api.test";
const WEB = "http://web.test";
const SESSION = "better-auth.session_token=abc.def";

const realFetch = globalThis.fetch;
const realServerUrl = process.env.NEXT_PUBLIC_SERVER_URL;
const apiCalls: { headers: Headers; method?: string; url: string }[] = [];

beforeEach(() => {
	apiCalls.length = 0;
	process.env.NEXT_PUBLIC_SERVER_URL = SERVER;
	globalThis.fetch = mock(
		async (url: string | URL | Request, init?: RequestInit) => {
			apiCalls.push({
				headers: new Headers(init?.headers),
				method: init?.method,
				url: String(url),
			});
			return new Response(null, { status: 204 });
		}
	) as unknown as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
	process.env.NEXT_PUBLIC_SERVER_URL = realServerUrl;
});

function close(cookie?: string) {
	const headers = new Headers({ origin: WEB });
	if (cookie) {
		headers.set("cookie", cookie);
	}
	return POST(
		new NextRequest(`${WEB}/api/welcome`, { headers, method: "POST" })
	);
}

describe("POST /api/welcome", () => {
	it("sets the cookie and tells nobody else for a visitor who is not signed in", async () => {
		const response = await close();

		expect(response.status).toBe(204);
		expect(response.cookies.get(WELCOME_COOKIE)?.value).toBe("1");
		expect(apiCalls).toEqual([]);
	});

	it("sets the cookie and marks the account for a signed-in visitor", async () => {
		const response = await close(SESSION);

		expect(response.status).toBe(204);
		expect(response.cookies.get(WELCOME_COOKIE)?.value).toBe("1");
		expect(apiCalls).toHaveLength(1);
		expect(apiCalls[0]?.url).toBe(`${SERVER}${WELCOME_ACCOUNT_PATH}`);
		expect(apiCalls[0]?.method).toBe("POST");
		expect(apiCalls[0]?.headers.get("cookie")).toBe(SESSION);
		expect(apiCalls[0]?.headers.get("origin")).toBe(WEB);
	});

	it("still sets the cookie when the API is down", async () => {
		globalThis.fetch = mock(() =>
			Promise.reject(new TypeError("fetch failed"))
		) as unknown as typeof fetch;

		const response = await close(SESSION);

		expect(response.status).toBe(204);
		expect(response.cookies.get(WELCOME_COOKIE)?.value).toBe("1");
	});
});
