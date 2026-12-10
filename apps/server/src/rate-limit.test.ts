import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { callerKey, createWindowLimiter, rateLimit } from "./rate-limit.ts";

const SHA256_HEX = /^[a-f0-9]{64}$/;

function clock(start = 0) {
	let time = start;
	return {
		advance: (ms: number) => {
			time += ms;
		},
		now: () => time,
	};
}

describe("createWindowLimiter", () => {
	test("admits up to the limit in a window, then asks the caller to wait", () => {
		const time = clock(1000);
		const limiter = createWindowLimiter({
			limit: 2,
			now: time.now,
			windowMs: 60_000,
		});
		expect(limiter.admit("a")).toEqual({ ok: true, remaining: 1 });
		expect(limiter.admit("a")).toEqual({ ok: true, remaining: 0 });
		expect(limiter.admit("a")).toEqual({ ok: false, retryAfterSeconds: 59 });
		expect(limiter.admit("b").ok).toBe(true);
	});

	test("a new window starts every count afresh", () => {
		const time = clock();
		const limiter = createWindowLimiter({
			limit: 1,
			now: time.now,
			windowMs: 1000,
		});
		expect(limiter.admit("a").ok).toBe(true);
		expect(limiter.admit("a").ok).toBe(false);
		time.advance(1000);
		expect(limiter.admit("a").ok).toBe(true);
	});

	test("a full map sends unknown callers to one shared window", () => {
		const time = clock();
		const limiter = createWindowLimiter({
			limit: 1,
			maxKeys: 2,
			now: time.now,
			windowMs: 1000,
		});
		expect(limiter.admit("a").ok).toBe(true);
		expect(limiter.admit("b").ok).toBe(true);
		expect(limiter.admit("c").ok).toBe(true);
		expect(limiter.admit("d").ok).toBe(false);
		expect(limiter.size()).toBeLessThanOrEqual(3);
	});

	test("old windows are swept when the map is full", () => {
		const time = clock();
		const limiter = createWindowLimiter({
			limit: 1,
			maxKeys: 2,
			now: time.now,
			windowMs: 1000,
		});
		limiter.admit("a");
		limiter.admit("b");
		time.advance(1000);
		expect(limiter.admit("c").ok).toBe(true);
		expect(limiter.admit("d").ok).toBe(true);
	});
});

describe("callerKey", () => {
	test("hashes the address and never returns it", () => {
		const key = callerKey(new Headers({ "cf-connecting-ip": "203.0.113.9" }));
		expect(key).toMatch(SHA256_HEX);
		expect(key).not.toContain("203.0.113.9");
	});

	test("prefers the Cloudflare address over forwarded headers", () => {
		const cloudflare = callerKey(
			new Headers({
				"cf-connecting-ip": "203.0.113.9",
				"x-forwarded-for": "198.51.100.1",
			})
		);
		expect(cloudflare).toBe(
			callerKey(new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))
		);
	});
});

describe("rateLimit", () => {
	test("answers 429 with Retry-After once a caller is over the limit", async () => {
		const app = new Hono();
		app.use(
			"*",
			rateLimit(createWindowLimiter({ limit: 1, windowMs: 60_000 }))
		);
		app.get("/", (c) => c.text("ok"));
		const headers = { "cf-connecting-ip": "203.0.113.9" };
		expect((await app.request("/", { headers })).status).toBe(200);
		const limited = await app.request("/", { headers });
		expect(limited.status).toBe(429);
		expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
		expect(await limited.json()).toMatchObject({ error: "rate_limited" });
	});
});
