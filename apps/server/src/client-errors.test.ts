import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { clientErrorHandler } from "./client-errors.ts";
import { requestId } from "./log-context.ts";
import { createWindowLimiter } from "./rate-limit.ts";

const IPHONE =
	"Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

function report(overrides: Record<string, unknown> = {}) {
	return {
		build: "build-1",
		commit: "31B1847C",
		digest: null,
		errorId: "k3v9x2m7q1ab",
		lastRequestId: "abc123def456",
		message: "Cannot read properties of undefined",
		name: "TypeError",
		page: "/posts/abc?email=person@example.com",
		requestId: null,
		source: "boundary",
		stack:
			"TypeError: x\n    at a (https://updatenight.com/_next/a.js?v=1:1:2)",
		viewport: "390x844",
		...overrides,
	};
}

function app(lines: string[], limit = 10) {
	const server = new Hono<{ Variables: { log: unknown; requestId: string } }>();
	server.use(requestId());
	server.use(async (c, next) => {
		c.set("log", {
			error: () => undefined,
			getContext: () => ({
				user: { email: "person@example.com", id: "user_7" },
			}),
			set: () => undefined,
		});
		await next();
	});
	server.post(
		"/api/client-errors",
		clientErrorHandler({
			limiter: createWindowLimiter({ limit, windowMs: 60_000 }),
			now: () => new Date("2026-12-14T04:00:00.000Z"),
			write: (line) => lines.push(line),
		})
	);
	return server;
}

function post(server: Hono<never>, body: string) {
	return server.request("/api/client-errors", {
		body,
		headers: {
			"CF-Connecting-IP": "203.0.113.9",
			"Content-Type": "application/json",
			"User-Agent": IPHONE,
		},
		method: "POST",
	});
}

describe("POST /api/client-errors", () => {
	test("logs one clean JSON line and answers 204", async () => {
		const lines: string[] = [];
		const server = app(lines);
		const response = await post(
			server as never,
			JSON.stringify(report({ requestId: "fail-req-0001" }))
		);
		expect(response.status).toBe(204);
		expect(lines).toHaveLength(1);
		const line = JSON.parse(lines[0] ?? "{}");
		expect(line).toMatchObject({
			commit: "31b1847c",
			device: { browser: "Safari 18", device: "mobile", os: "iOS" },
			errorId: "k3v9x2m7q1ab",
			failedRequestId: "fail-req-0001",
			kind: "client_error",
			lastRequestId: "abc123def456",
			level: "warn",
			page: "/posts/abc",
			service: "updatenight-web",
			source: "boundary",
			time: "2026-12-14T04:00:00.000Z",
			userId: "user_7",
			viewport: "390x844",
		});
		expect(line.requestId).toBe(response.headers.get("x-request-id"));
		expect(lines[0]).not.toContain("person@example.com");
		expect(lines[0]).not.toContain("?v=1");
	});

	test("refuses a report that is not JSON or lacks its id", async () => {
		const lines: string[] = [];
		const server = app(lines);
		expect((await post(server as never, "not json")).status).toBe(400);
		expect(
			(await post(server as never, JSON.stringify(report({ errorId: "" }))))
				.status
		).toBe(400);
		expect(lines).toHaveLength(0);
	});

	test("refuses a report that is too large", async () => {
		const lines: string[] = [];
		const server = app(lines);
		const response = await post(
			server as never,
			JSON.stringify(report({ stack: "x".repeat(20_000) }))
		);
		expect(response.status).toBe(413);
		expect(lines).toHaveLength(0);
	});

	test("an address that sends too many gets 429", async () => {
		const lines: string[] = [];
		const server = app(lines, 2);
		const body = JSON.stringify(report());
		expect((await post(server as never, body)).status).toBe(204);
		expect((await post(server as never, body)).status).toBe(204);
		const third = await post(server as never, body);
		expect(third.status).toBe(429);
		expect(third.headers.get("Retry-After")).toBeTruthy();
		expect(lines).toHaveLength(2);
	});
});
