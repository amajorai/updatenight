import { describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import {
	currentRequestId,
	type RequestIdVariables,
	requestId,
	runInRequest,
	tagConsoleWithRequestId,
	taggedArgs,
	VERSION_HEADER,
} from "./log-context.ts";
import { handleServerError } from "./server-error.ts";
import { SERVER_VERSION } from "./version.ts";

const NEW_ID = /^[0-9a-z]{12}$/;

function app() {
	const server = new Hono<RequestIdVariables>();
	server.onError((error, c) => handleServerError(error, c, () => undefined));
	server.use(requestId());
	server.get("/ping", (c) => c.text("pong"));
	server.get("/seen", (c) =>
		c.json({ fromContext: c.get("requestId"), fromStore: currentRequestId() })
	);
	server.get("/boom", () => {
		throw new Error("boom");
	});
	server.get("/teapot", () => {
		throw new HTTPException(418, { message: "short and stout" });
	});
	server.get("/fixed", () => Response.redirect("https://example.com/", 302));
	return server;
}

describe("requestId middleware", () => {
	test("gives every answer a new id and the build when the caller sent none", async () => {
		const response = await app().request("/ping");
		expect(response.status).toBe(200);
		expect(response.headers.get("x-request-id")).toMatch(NEW_ID);
		expect(response.headers.get(VERSION_HEADER)).toBe(SERVER_VERSION);
	});

	test("keeps a well formed id the caller sent", async () => {
		const response = await app().request("/ping", {
			headers: { "X-Request-Id": "edge-1234abcd" },
		});
		expect(response.headers.get("x-request-id")).toBe("edge-1234abcd");
	});

	test("replaces an id that is not well formed", async () => {
		const response = await app().request("/ping", {
			headers: { "X-Request-Id": "bad id with spaces <script>" },
		});
		const id = response.headers.get("x-request-id");
		expect(id).toMatch(NEW_ID);
	});

	test("the handler sees the same id in the context and the async store", async () => {
		const response = await app().request("/seen");
		const body = (await response.json()) as {
			fromContext: string;
			fromStore: string;
		};
		expect(body.fromContext).toBe(response.headers.get("x-request-id") ?? "");
		expect(body.fromStore).toBe(body.fromContext);
	});

	test("error answers carry the id too", async () => {
		const boom = await app().request("/boom");
		expect(boom.status).toBe(500);
		expect(boom.headers.get("x-request-id")).toMatch(NEW_ID);
		const teapot = await app().request("/teapot");
		expect(teapot.status).toBe(418);
		expect(teapot.headers.get("x-request-id")).toMatch(NEW_ID);
	});

	test("answers with fixed headers are copied, not dropped", async () => {
		const response = await app().request("/fixed");
		expect(response.status).toBe(302);
		expect(response.headers.get("location")).toBe("https://example.com/");
		expect(response.headers.get("x-request-id")).toMatch(NEW_ID);
	});
});

describe("console lines", () => {
	test("taggedArgs puts the id in front of text, never inside JSON lines", () => {
		expect(taggedArgs(["hello", 1], "abc123def456")).toEqual([
			"[req abc123def456] hello",
			1,
		]);
		expect(taggedArgs([{ a: 1 }], "abc123def456")).toEqual([
			"[req abc123def456]",
			{ a: 1 },
		]);
		expect(taggedArgs(['{"level":"info"}'], "abc123def456")).toEqual([
			'{"level":"info"}',
		]);
		expect(taggedArgs(["hello"], undefined)).toEqual(["hello"]);
	});

	test("tagConsoleWithRequestId tags lines inside a request, once", () => {
		const lines: unknown[][] = [];
		const fake = {
			debug: (...args: unknown[]) => lines.push(args),
			error: (...args: unknown[]) => lines.push(args),
			info: (...args: unknown[]) => lines.push(args),
			log: (...args: unknown[]) => lines.push(args),
			warn: (...args: unknown[]) => lines.push(args),
		} as unknown as Console;
		tagConsoleWithRequestId(fake);
		tagConsoleWithRequestId(fake);
		fake.info("outside");
		runInRequest({ requestId: "abc123def456" }, () => {
			fake.warn("inside");
		});
		expect(lines).toEqual([["outside"], ["[req abc123def456] inside"]]);
	});
});
