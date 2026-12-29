// The request log never holds a reader's token: not in the event, not in
// what is printed. Each newsletter route with a token in its path or its
// query is called through the real request logger and a stub route. The
// tokens here are made up.
import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { initLogger } from "evlog";
import type { EvlogVariables } from "evlog/hono";
import { Hono } from "hono";
import { loggedPath, requestLog, TOKEN_MARK } from "./request-log.ts";

const TOKEN = "bWFkZS11cC1yZWFkZXI.c2lnbmF0dXJlLW9mLWEtbWFkZS11cC10b2tlbg";
const CONSOLE_METHODS = ["debug", "error", "info", "log", "warn"] as const;

/** Every newsletter request that carries a token, as mail and pages send it. */
const TOKEN_REQUESTS: readonly {
	headers?: Record<string, string>;
	logged: string;
	method: "GET" | "POST";
	url: string;
}[] = [
	{
		method: "GET",
		url: `/api/newsletter/u/${TOKEN}`,
		logged: "/api/newsletter/u/[token]",
	},
	{
		method: "POST",
		url: `/api/newsletter/u/${TOKEN}`,
		logged: "/api/newsletter/u/[token]",
	},
	{
		method: "GET",
		url: `/api/newsletter/c/${TOKEN}`,
		logged: "/api/newsletter/c/[token]",
	},
	{
		method: "GET",
		url: `/api/newsletter/o/${TOKEN}.gif`,
		logged: "/api/newsletter/o/[token].gif",
	},
	{
		method: "GET",
		url: `/api/alerts/email/u/${TOKEN}`,
		logged: "/api/alerts/email/u/[token]",
	},
	{
		method: "POST",
		url: `/api/alerts/email/u/${TOKEN}`,
		logged: "/api/alerts/email/u/[token]",
	},
	{
		method: "GET",
		url: `/api/alerts/email/unsubscribe?token=${TOKEN}`,
		logged: "/api/alerts/email/unsubscribe",
	},
	{
		method: "GET",
		url: `/api/outreach/opt-out/u/${TOKEN}`,
		logged: "/api/outreach/opt-out/u/[token]",
	},
	{
		method: "POST",
		url: `/api/outreach/opt-out/u/${TOKEN}`,
		logged: "/api/outreach/opt-out/u/[token]",
	},
	{
		method: "GET",
		url: `/api/outreach/opt-out/unsubscribe?token=${TOKEN}`,
		logged: "/api/outreach/opt-out/unsubscribe",
	},
	// A damaged address still holds the token: all of it is masked.
	{
		method: "GET",
		url: `/api/newsletter/c/${TOKEN}/extra/part`,
		logged: "/api/newsletter/c/[token]",
	},
	{
		method: "GET",
		url: `/api/newsletter/preferences?token=${TOKEN}`,
		logged: "/api/newsletter/preferences",
	},
	{
		method: "GET",
		url: `/api/newsletter/unsubscribe?token=${TOKEN}`,
		logged: "/api/newsletter/unsubscribe",
	},
	{
		method: "POST",
		url: `/api/newsletter/unsubscribe?token=${TOKEN}`,
		logged: "/api/newsletter/unsubscribe",
	},
	{
		method: "POST",
		url: `/api/newsletter/confirm?token=${TOKEN}`,
		logged: "/api/newsletter/confirm",
	},
	// The page a reader came from holds the token in its query.
	{
		method: "POST",
		url: "/api/newsletter/preferences",
		headers: {
			referer: `https://updatenight.com/newsletter/preferences?token=${TOKEN}`,
		},
		logged: "/api/newsletter/preferences",
	},
];

interface LoggedEvent {
	event: Record<string, unknown>;
	headers?: Record<string, string>;
	request?: Record<string, unknown>;
}

let events: LoggedEvent[] = [];
let printed: string[] = [];
let restore: (() => void)[] = [];

/** The server's logger around stub routes; `fail` makes every route throw. */
function appWith(fail = false) {
	const app = new Hono<EvlogVariables>();
	app.onError((_error, c) => c.json({ error: "failed" }, 500));
	app.use(
		requestLog({
			drain: (context) => {
				events.push(context as LoggedEvent);
			},
		})
	);
	app.all("*", (c) => {
		if (fail) {
			throw new Error("the route failed");
		}
		return c.json({ ok: true });
	});
	return app;
}

beforeEach(() => {
	events = [];
	printed = [];
	restore = [];
	initLogger({ env: { service: "request-log-test" }, pretty: false });
	for (const name of CONSOLE_METHODS) {
		const spy = spyOn(console, name).mockImplementation(
			(...args: unknown[]) => {
				printed.push(
					args
						.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg)))
						.join(" ")
				);
			}
		);
		restore.push(() => spy.mockRestore());
	}
});

afterEach(() => {
	for (const undo of restore) {
		undo();
	}
});

describe("loggedPath", () => {
	it("masks the token of each newsletter path and drops every query", () => {
		for (const request of TOKEN_REQUESTS) {
			expect(loggedPath(request.url)).toBe(request.logged);
		}
		expect(TOKEN_MARK).toBe("[token]");
	});

	it("leaves every other path as it is", () => {
		for (const path of [
			"/api/newsletter/issues/weekly-2026-12-12",
			"/api/newsletter/subscribe",
			"/api/newsletter/u",
			"/api/newsletter/unsubscribe",
			"/api/entries/some-tool",
			"/ping",
		]) {
			expect(loggedPath(path)).toBe(path);
		}
	});
});

describe("the request log", () => {
	it("logs each token request without its token", async () => {
		const app = appWith();
		for (const request of TOKEN_REQUESTS) {
			events = [];
			printed = [];
			const response = await app.request(request.url, {
				method: request.method,
				headers: request.headers,
			});
			expect(response.status).toBe(200);
			// The request was logged: with the masked path, and nothing else of it.
			expect(events).toHaveLength(1);
			expect(events[0]?.event).toMatchObject({
				method: request.method,
				path: request.logged,
				status: 200,
			});
			expect(events[0]?.request?.path).toBe(request.logged);
			expect(printed.join("\n")).toContain(request.logged);
			const all = `${JSON.stringify(events)}\n${printed.join("\n")}`;
			expect(all).not.toContain(TOKEN);
			expect(all).not.toContain("token=");
		}
	});

	it("logs a failing token request without its token", async () => {
		const app = appWith(true);
		const response = await app.request(`/api/newsletter/u/${TOKEN}`, {
			method: "POST",
		});
		expect(response.status).toBe(500);
		expect(events).toHaveLength(1);
		expect(events[0]?.event.path).toBe("/api/newsletter/u/[token]");
		expect(`${JSON.stringify(events)}\n${printed.join("\n")}`).not.toContain(
			TOKEN
		);
	});

	it("hands the logger of the request to the routes", async () => {
		const app = new Hono<EvlogVariables>();
		app.use(requestLog());
		app.get("/ping", (c) => c.text(typeof c.get("log").set));
		expect(await (await app.request("/ping")).text()).toBe("function");
	});
});
