/**
 * POST /api/client-errors: the web app reports an error that happened in a
 * browser (an error screen, an uncaught error, a rejected promise). The
 * report is checked and cleaned (normalizeClientError), the device is read
 * from the User-Agent header, the user's id (never an email) comes from the
 * session, and it is all written as one JSON line with the error id the
 * person saw. Each address may send a few a minute; the rest get 429.
 */
import {
	CLIENT_ERROR_MAX_BYTES,
	normalizeClientError,
	summarizeUserAgent,
} from "@updatenight/config/client-error";
import type { RequestLogger } from "evlog";
import type { Handler } from "hono";
import {
	callerKey,
	createWindowLimiter,
	tooManyRequests,
	type WindowLimiter,
} from "./rate-limit.ts";
import { type LogWriter, loggedUserId } from "./server-error.ts";
import { SERVER_COMMIT, SERVER_VERSION } from "./version.ts";

/** Reports one address may send a minute. */
export const CLIENT_ERRORS_PER_MINUTE = 10;

export interface ClientErrorOptions {
	limiter?: WindowLimiter;
	now?: () => Date;
	write?: LogWriter;
}

function bad(message: string, status: 400 | 413) {
	return Response.json({ error: "invalid_report", message }, { status });
}

/** The handler of POST /api/client-errors. */
export function clientErrorHandler({
	limiter = createWindowLimiter({
		limit: CLIENT_ERRORS_PER_MINUTE,
		windowMs: 60_000,
	}),
	now = () => new Date(),
	write = (line) => console.warn(line),
}: ClientErrorOptions = {}): Handler {
	return async (c) => {
		const admission = limiter.admit(callerKey(c.req.raw.headers));
		if (!admission.ok) {
			return tooManyRequests(c, admission.retryAfterSeconds);
		}
		const declared = Number(c.req.header("content-length") ?? 0);
		if (declared > CLIENT_ERROR_MAX_BYTES) {
			return bad("The report is too large.", 413);
		}
		const body = await c.req.text();
		if (body.length > CLIENT_ERROR_MAX_BYTES) {
			return bad("The report is too large.", 413);
		}
		let input: unknown;
		try {
			input = JSON.parse(body);
		} catch {
			return bad("The report is not JSON.", 400);
		}
		const report = normalizeClientError(input);
		if (!report) {
			return bad("The report is missing its id, source or message.", 400);
		}
		const log = c.get("log") as RequestLogger | undefined;
		const { requestId: failedRequestId, ...rest } = report;
		write(
			JSON.stringify({
				level: "warn",
				kind: "client_error",
				time: now().toISOString(),
				service: "updatenight-web",
				// This report's own request, and the API build that took it.
				requestId: (c.get("requestId") as string | undefined) ?? null,
				apiVersion: SERVER_VERSION,
				apiCommit: SERVER_COMMIT,
				userId: loggedUserId(log),
				device: summarizeUserAgent(c.req.header("user-agent")),
				...rest,
				// The API request whose failure the page showed, if it was one.
				failedRequestId,
			})
		);
		try {
			log?.set({ clientError: { errorId: report.errorId } });
		} catch {
			// The wide event is already out; the line above has it all.
		}
		return c.body(null, 204);
	};
}
