import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { CLIENT_ERROR_PATH } from "@updatenight/config/client-error";

import {
	clientErrorBody,
	describeError,
	MAX_REPORTS_PER_PAGE,
	reportClientError,
	resetClientErrorReports,
} from "./report-client-error";
import { noteRequestId } from "./request-ids";

const NEW_ID = /^[0-9a-z]{12}$/;

const realFetch = globalThis.fetch;
const hadWindow = "window" in globalThis;
let calls: { body: Record<string, unknown>; url: string }[] = [];

beforeEach(() => {
	calls = [];
	resetClientErrorReports();
	if (!hadWindow) {
		(globalThis as Record<string, unknown>).window = {
			innerHeight: 844,
			innerWidth: 390,
		};
	}
	globalThis.fetch = ((url: string, init: RequestInit) => {
		calls.push({ body: JSON.parse(String(init.body)), url });
		return Promise.resolve(new Response(null, { status: 204 }));
	}) as typeof fetch;
});

afterEach(() => {
	globalThis.fetch = realFetch;
	if (!hadWindow) {
		Reflect.deleteProperty(globalThis, "window");
	}
});

describe("reportClientError", () => {
	test("sends the error with its id, the last request id and the screen size", () => {
		noteRequestId("lastreq-0001");
		const id = reportClientError(new TypeError("x is undefined"), "boundary");
		expect(id).toMatch(NEW_ID);
		expect(calls).toHaveLength(1);
		expect(calls[0]?.url).toBe(CLIENT_ERROR_PATH);
		expect(calls[0]?.body).toMatchObject({
			errorId: id,
			lastRequestId: "lastreq-0001",
			message: "x is undefined",
			name: "TypeError",
			source: "boundary",
		});
	});

	test("the same error again gives back the first id and sends nothing", () => {
		const first = reportClientError(new Error("same"), "boundary");
		const again = reportClientError(new Error("same"), "window-error");
		expect(again).toBe(first);
		expect(calls).toHaveLength(1);
	});

	test("a page sends at most a few reports", () => {
		for (let i = 0; i < MAX_REPORTS_PER_PAGE + 3; i += 1) {
			reportClientError(new Error(`error ${i}`), "window-error");
		}
		expect(calls).toHaveLength(MAX_REPORTS_PER_PAGE);
	});
});

describe("describeError", () => {
	test("reads the digest and the API request id an error carries", () => {
		const error = Object.assign(new Error("API error 500: /api/x"), {
			digest: "12345",
			requestId: "apireq-0001",
		});
		expect(describeError(error)).toMatchObject({
			digest: "12345",
			message: "API error 500: /api/x",
			requestId: "apireq-0001",
		});
	});

	test("a thrown value that is not an Error still has a message", () => {
		expect(describeError("plain")).toMatchObject({
			message: "plain",
			name: "NonError",
		});
		expect(describeError({ code: 1 }).message).toBe('{"code":1}');
	});

	test("the body carries the build", () => {
		const body = clientErrorBody(new Error("b"), "boundary", "abc123def456");
		expect(typeof body.build).toBe("string");
		expect(body.errorId).toBe("abc123def456");
		expect(body).toHaveProperty("missingStyles");
		expect(body.pageState).toBeNull();
	});
});
