import { describe, expect, it, mock } from "bun:test";
import { hasSessionCookieIn, isSessionCookieName } from "./session-cookie";
import {
	accountClosedWelcome,
	showWelcomeBanner,
	WELCOME_ACCOUNT_PATH,
	welcomeClosedCookie,
} from "./welcome";
import { closeWelcomeForAccount } from "./welcome-account";

const SERVER = "http://api.test";
const WEB = "http://web.test";
const SESSION = "better-auth.session_token=abc.def";

describe("whether the home page shows the welcome banner", () => {
	it("shows it until it is closed one way or the other", () => {
		expect(
			showWelcomeBanner({ closedByAccount: false, closedInBrowser: false })
		).toBe(true);
	});

	it("leaves it out when this browser closed it", () => {
		expect(
			showWelcomeBanner({ closedByAccount: false, closedInBrowser: true })
		).toBe(false);
	});

	it("leaves it out when the account closed it on another device", () => {
		expect(
			showWelcomeBanner({ closedByAccount: true, closedInBrowser: false })
		).toBe(false);
		expect(
			showWelcomeBanner({ closedByAccount: true, closedInBrowser: true })
		).toBe(false);
	});

	it("reads the close of the account from its session only", () => {
		expect(accountClosedWelcome(null)).toBe(false);
		expect(accountClosedWelcome({ user: {} })).toBe(false);
		expect(accountClosedWelcome({ user: { welcomeClosedAt: null } })).toBe(
			false
		);
		expect(
			accountClosedWelcome({
				user: { welcomeClosedAt: "2026-12-07T08:00:00.000Z" },
			})
		).toBe(true);
	});
});

describe("the cookie the page writes on a close", () => {
	it("stays for a year on every page", () => {
		expect(welcomeClosedCookie("http:")).toBe(
			"un_welcome_closed=1; Max-Age=31536000; Path=/; SameSite=Lax"
		);
	});

	it("is secure on https only: Safari drops a secure one on http", () => {
		expect(welcomeClosedCookie("https:")).toEndWith("; Secure");
		expect(welcomeClosedCookie("http:")).not.toContain("Secure");
	});
});

describe("the session cookie", () => {
	it("is known by its name, plain or with the secure prefix", () => {
		expect(isSessionCookieName("better-auth.session_token")).toBe(true);
		expect(isSessionCookieName("__Secure-better-auth.session_token")).toBe(
			true
		);
		expect(isSessionCookieName("better-auth.session_data")).toBe(false);
		expect(isSessionCookieName("un_welcome_closed")).toBe(false);
	});

	it("is found in a Cookie header by name, never by value", () => {
		expect(hasSessionCookieIn(null)).toBe(false);
		expect(hasSessionCookieIn("")).toBe(false);
		expect(hasSessionCookieIn(`theme=dark; ${SESSION}`)).toBe(true);
		expect(hasSessionCookieIn("note=session_token")).toBe(false);
	});
});

function recordingFetch(status = 204) {
	return mock(
		async (_url: string | URL | Request, _init?: RequestInit) =>
			new Response(null, { status })
	);
}

describe("telling the API that the account closed the banner", () => {
	it("sends nothing for a visitor who is not signed in", async () => {
		const fetcher = recordingFetch();

		const told = await closeWelcomeForAccount(
			{ cookie: "un_welcome_closed=1", origin: WEB },
			SERVER,
			fetcher as unknown as typeof fetch
		);

		expect(told).toBe(false);
		expect(fetcher).not.toHaveBeenCalled();
	});

	it("posts to the account route with the cookie and origin of the browser and no body", async () => {
		const fetcher = recordingFetch();

		const told = await closeWelcomeForAccount(
			{ cookie: SESSION, origin: WEB },
			SERVER,
			fetcher as unknown as typeof fetch
		);

		expect(told).toBe(true);
		expect(fetcher).toHaveBeenCalledTimes(1);
		const [url, init] = fetcher.mock.calls[0] ?? [];
		expect(url).toBe(`${SERVER}${WELCOME_ACCOUNT_PATH}`);
		expect(init?.method).toBe("POST");
		expect(init?.body).toBeUndefined();
		const headers = new Headers(init?.headers);
		expect(headers.get("cookie")).toBe(SESSION);
		expect(headers.get("origin")).toBe(WEB);
	});

	it("never fails when the API refuses or cannot be reached", async () => {
		const refused = recordingFetch(429);
		expect(
			await closeWelcomeForAccount(
				{ cookie: SESSION, origin: WEB },
				SERVER,
				refused as unknown as typeof fetch
			)
		).toBe(false);

		const down = mock(() => Promise.reject(new TypeError("fetch failed")));
		expect(
			await closeWelcomeForAccount(
				{ cookie: SESSION, origin: WEB },
				SERVER,
				down as unknown as typeof fetch
			)
		).toBe(false);
	});

	it("sends nothing when no API address is configured", async () => {
		const fetcher = recordingFetch();

		expect(
			await closeWelcomeForAccount(
				{ cookie: SESSION, origin: WEB },
				"",
				fetcher as unknown as typeof fetch
			)
		).toBe(false);
		expect(fetcher).not.toHaveBeenCalled();
	});
});
