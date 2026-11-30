import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { Hono } from "hono";
import type { AppEnv } from "../types.ts";

import { requireRoleMiddleware, requireUserMiddleware } from "./guards.ts";

const ORIGIN_SETTINGS = [
	"BETTER_AUTH_URL",
	"CORS_EXTENSION_ORIGINS",
	"CORS_ORIGIN",
] as const;
const saved = new Map<string, string | undefined>();

// Bun reports the request URL as plain http behind the TLS-terminating proxy.
const PROXIED_URL = "http://api.updatenight.test/write";

function guardedApp() {
	const app = new Hono<AppEnv>();
	app.use("*", async (c, next) => {
		c.set("user", {
			id: "user-1",
			email: "builder@example.com",
			role: "admin",
		});
		await next();
	});
	app.post("/write", requireUserMiddleware(), (c) => c.json({ ok: true }));
	app.post("/admin", requireRoleMiddleware("admin"), (c) =>
		c.json({ ok: true })
	);
	return app;
}

function cookieWrite(origin: string | undefined, url = PROXIED_URL) {
	const headers = new Headers({ cookie: "session=x" });
	if (origin !== undefined) {
		headers.set("origin", origin);
	}
	return guardedApp().request(url, { method: "POST", headers });
}

beforeEach(() => {
	for (const name of ORIGIN_SETTINGS) {
		saved.set(name, process.env[name]);
	}
	process.env.BETTER_AUTH_URL = "https://api.updatenight.test";
	process.env.CORS_ORIGIN = "https://app.updatenight.test";
	process.env.CORS_EXTENSION_ORIGINS =
		"chrome-extension://abcdefghijklmnopabcdefghijklmnop";
});

afterEach(() => {
	for (const name of ORIGIN_SETTINGS) {
		const value = saved.get(name);
		if (value === undefined) {
			delete process.env[name];
		} else {
			process.env[name] = value;
		}
	}
});

describe("origin guard behind a TLS proxy", () => {
	it("accepts the public https API origin, the web origin and a configured extension", async () => {
		for (const origin of [
			"https://api.updatenight.test",
			"https://app.updatenight.test",
			"chrome-extension://abcdefghijklmnopabcdefghijklmnop",
		]) {
			expect((await cookieWrite(origin)).status).toBe(200);
		}
		const admin = await cookieWrite(
			"https://api.updatenight.test",
			"http://api.updatenight.test/admin"
		);
		expect(admin.status).toBe(200);
	});

	it("refuses look-alike and opaque origins", async () => {
		for (const origin of [
			"https://api.updatenight.test.evil.test",
			"https://evil.test/?https://api.updatenight.test",
			"https://api.updatenight.test@evil.test",
			"https://api.updatenight.test:8443",
			"chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba",
			"null",
		]) {
			const response = await cookieWrite(origin);
			expect(response.status).toBe(403);
			expect(await response.json()).toEqual({ error: "Untrusted origin" });
		}
		const admin = await cookieWrite(
			"https://api.updatenight.test.evil.test",
			"http://api.updatenight.test/admin"
		);
		expect(admin.status).toBe(403);
	});

	it("still refuses a cookie mutation that carries no Origin", async () => {
		expect((await cookieWrite(undefined)).status).toBe(403);
	});

	it("does not take the scheme or host from forwarding headers", async () => {
		const response = await guardedApp().request(PROXIED_URL, {
			method: "POST",
			headers: {
				cookie: "session=x",
				origin: "https://evil.test",
				"x-forwarded-host": "evil.test",
				"x-forwarded-proto": "https",
			},
		});
		expect(response.status).toBe(403);

		// Without the configured API origin, a forwarding header cannot stand in.
		delete process.env.BETTER_AUTH_URL;
		const unconfigured = await guardedApp().request(PROXIED_URL, {
			method: "POST",
			headers: {
				cookie: "session=x",
				origin: "https://api.updatenight.test",
				"x-forwarded-proto": "https",
			},
		});
		expect(unconfigured.status).toBe(403);
	});
});
