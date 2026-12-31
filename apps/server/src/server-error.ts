/**
 * What the server writes when a request fails with an error nobody caught:
 * one JSON line with the request id, the route, the user's id (never an
 * email), the build and the stack, so the "Error id" a person quotes leads
 * to it. The caller gets a plain answer with the same request id and none
 * of the details.
 */
import { scrubText } from "@updatenight/config/client-error";
import type { RequestLogger } from "evlog";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { loggedPath } from "./request-log.ts";
import { SERVER_COMMIT, SERVER_VERSION } from "./version.ts";

const STACK_LIMIT = 6000;
const MESSAGE_LIMIT = 1000;

export type LogWriter = (line: string) => void;

/** The user id evlog's identify step put on the request's wide event. */
export function loggedUserId(log: RequestLogger | undefined): string | null {
	try {
		const context = log?.getContext() as
			| { user?: { id?: unknown }; userId?: unknown }
			| undefined;
		const id = context?.userId ?? context?.user?.id;
		return typeof id === "string" && id ? id : null;
	} catch {
		return null;
	}
}

/** The log record of an error a request ended with. */
export function serverErrorRecord(
	error: Error,
	c: Context,
	now: Date = new Date()
) {
	const log = c.get("log") as RequestLogger | undefined;
	return {
		level: "error",
		kind: "server_error",
		time: now.toISOString(),
		service: "updatenight-server",
		version: SERVER_VERSION,
		commit: SERVER_COMMIT,
		requestId: (c.get("requestId") as string | undefined) ?? null,
		method: c.req.method,
		route: c.req.routePath,
		path: loggedPath(c.req.path),
		userId: loggedUserId(log),
		error: {
			name: error.constructor?.name || error.name || "Error",
			message: scrubText(String(error.message ?? ""), MESSAGE_LIMIT),
			stack: error.stack ? scrubText(error.stack, STACK_LIMIT) : null,
		},
	};
}

/**
 * The server's onError: an HTTPException answers with its own response, or
 * with its status and its message as JSON when it has none; anything else is
 * logged in full and answered with a plain 500 that names the request id.
 */
export function handleServerError(
	error: Error,
	c: Context,
	write: LogWriter = (line) => console.error(line)
): Response {
	if (error instanceof HTTPException) {
		// The validator throws one for a body that is not valid JSON. Without
		// this its answer would be plain text, unlike every other error.
		return error.res
			? error.getResponse()
			: c.json({ error: error.message || "Request failed" }, error.status);
	}
	const record = serverErrorRecord(error, c);
	write(JSON.stringify(record));
	try {
		(c.get("log") as RequestLogger | undefined)?.error(error, {
			route: record.route,
		});
	} catch {
		// The wide event is already out; the line above has it all.
	}
	return c.json(
		{
			error: "internal_error",
			message: "Something went wrong. Try again.",
			requestId: record.requestId,
		},
		500
	);
}
