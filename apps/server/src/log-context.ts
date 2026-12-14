/**
 * The request a line of the server's log belongs to. Every request gets an id
 * (X-Request-Id: the caller's when it is well formed, else a new one), the
 * answer carries it back, and while the request runs every console line the
 * server prints starts with "[req <id>]", so a reported id finds all of its
 * lines. JSON lines (the evlog wide event, server and client error lines)
 * carry the id as a field and are left as they are.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import {
	REQUEST_ID_HEADER,
	requestIdOrNew,
} from "@updatenight/config/request-id";
import type { MiddlewareHandler } from "hono";
import { SERVER_VERSION } from "./version.ts";

/** The header that names the build that answered. */
export const VERSION_HEADER = "x-app-version";

export interface RequestContext {
	requestId: string;
}

export interface RequestIdVariables {
	Variables: { requestId: string };
}

const requests = new AsyncLocalStorage<RequestContext>();

/** The id of the request the caller runs in, if any. */
export function currentRequestId(): string | undefined {
	return requests.getStore()?.requestId;
}

/** Runs `fn` as part of the request `context`. */
export function runInRequest<T>(context: RequestContext, fn: () => T): T {
	return requests.run(context, fn);
}

/** The arguments of a console call with the request id in front. */
export function taggedArgs(
	args: unknown[],
	requestId: string | undefined
): unknown[] {
	if (!requestId) {
		return args;
	}
	const [first, ...rest] = args;
	if (typeof first === "string") {
		// A JSON line names its request itself.
		if (first.startsWith("{")) {
			return args;
		}
		return [`[req ${requestId}] ${first}`, ...rest];
	}
	return [`[req ${requestId}]`, ...args];
}

const CONSOLE_METHODS = ["debug", "error", "info", "log", "warn"] as const;
const TAGGED = Symbol.for("updatenight.console.tagged");

/** Makes every console line printed inside a request carry its id. Once. */
export function tagConsoleWithRequestId(target: Console = console): void {
	const marked = target as Console & { [TAGGED]?: boolean };
	if (marked[TAGGED]) {
		return;
	}
	marked[TAGGED] = true;
	for (const method of CONSOLE_METHODS) {
		const original = target[method].bind(target);
		target[method] = (...args: unknown[]) =>
			original(...taggedArgs(args, currentRequestId()));
	}
}

/** Sets a header on an answer, copying the answer when its headers are fixed. */
function withHeaders(
	response: Response,
	headers: Record<string, string>
): Response | null {
	try {
		for (const [name, value] of Object.entries(headers)) {
			response.headers.set(name, value);
		}
		return null;
	} catch {
		const copy = new Response(response.body, response);
		for (const [name, value] of Object.entries(headers)) {
			copy.headers.set(name, value);
		}
		return copy;
	}
}

/**
 * The first middleware of the server: gives the request its id, runs the
 * rest of it inside that id, and sends the id and the build back on every
 * answer, error answers included.
 */
export function requestId(): MiddlewareHandler<RequestIdVariables> {
	return async (c, next) => {
		const id = requestIdOrNew(c.req.header(REQUEST_ID_HEADER));
		c.set("requestId", id);
		await runInRequest({ requestId: id }, () => next());
		const copy = withHeaders(c.res, {
			[REQUEST_ID_HEADER]: id,
			[VERSION_HEADER]: SERVER_VERSION,
		});
		if (copy) {
			c.res = copy;
		}
	};
}
