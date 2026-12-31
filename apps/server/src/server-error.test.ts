import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { requestId } from "./log-context.ts";
import { handleServerError, loggedUserId } from "./server-error.ts";
import { SERVER_COMMIT, SERVER_VERSION } from "./version.ts";

function fakeLog(context: Record<string, unknown>) {
	const errors: unknown[] = [];
	return {
		errors,
		log: {
			error: (error: unknown) => errors.push(error),
			getContext: () => context,
			set: () => undefined,
		},
	};
}

function app(lines: string[], context: Record<string, unknown> = {}) {
	const { errors, log } = fakeLog(context);
	const server = new Hono<{ Variables: { log: unknown; requestId: string } }>();
	server.onError((error, c) =>
		handleServerError(error, c, (line) => lines.push(line))
	);
	server.use(requestId());
	server.use(async (c, next) => {
		c.set("log", log);
		await next();
	});
	server.get("/posts/:id", () => {
		throw new TypeError("cannot read x of undefined, user a@b.test");
	});
	server.get("/malformed", () => {
		throw new HTTPException(400, {
			message: "Malformed JSON in request body",
		});
	});
	server.get("/own-answer", () => {
		throw new HTTPException(401, {
			res: new Response("mine", { status: 401 }),
		});
	});
	return { errors, server };
}

describe("handleServerError", () => {
	test("answers a plain 500 that names the request id", async () => {
		const lines: string[] = [];
		const { server } = app(lines);
		const response = await server.request("/posts/abc", {
			headers: { "X-Request-Id": "trace-test-01" },
		});
		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({
			error: "internal_error",
			message: "Something went wrong. Try again.",
			requestId: "trace-test-01",
		});
	});

	test("answers an HTTPException as JSON with its own status, unlogged", async () => {
		const lines: string[] = [];
		const { server } = app(lines);
		const response = await server.request("/malformed");
		expect(response.status).toBe(400);
		expect(response.headers.get("content-type")).toContain("application/json");
		expect(await response.json()).toEqual({
			error: "Malformed JSON in request body",
		});
		expect(lines).toEqual([]);
	});

	test("keeps the response an HTTPException brings", async () => {
		const { server } = app([]);
		const response = await server.request("/own-answer");
		expect(response.status).toBe(401);
		expect(await response.text()).toBe("mine");
	});

	test("writes one JSON line with route, user id, build and stack, no email", async () => {
		const lines: string[] = [];
		const { errors, server } = app(lines, {
			user: { email: "person@example.com", id: "user_42" },
		});
		await server.request("/posts/abc?token=secret", {
			headers: { "X-Request-Id": "trace-test-02" },
		});
		expect(lines).toHaveLength(1);
		const record = JSON.parse(lines[0] ?? "{}");
		expect(record).toMatchObject({
			commit: SERVER_COMMIT,
			kind: "server_error",
			level: "error",
			method: "GET",
			path: "/posts/abc",
			requestId: "trace-test-02",
			route: "/posts/:id",
			userId: "user_42",
			version: SERVER_VERSION,
		});
		expect(record.error.name).toBe("TypeError");
		expect(record.error.message).toBe(
			"cannot read x of undefined, user [email]"
		);
		expect(record.error.stack).toContain("server-error.test.ts");
		expect(lines[0]).not.toContain("person@example.com");
		expect(lines[0]).not.toContain("secret");
		expect(errors).toHaveLength(1);
	});

	test("loggedUserId reads userId or user.id, else null", () => {
		expect(loggedUserId(fakeLog({ userId: "u1" }).log as never)).toBe("u1");
		expect(loggedUserId(fakeLog({ user: { id: "u2" } }).log as never)).toBe(
			"u2"
		);
		expect(loggedUserId(fakeLog({}).log as never)).toBeNull();
		expect(loggedUserId(undefined)).toBeNull();
	});
});
