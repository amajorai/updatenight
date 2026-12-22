import { NEEDS_CONNECTION } from "./offline/online";
import { digestOf, refusalText } from "./two-step/refusal";

/** An HTTP error answer from the Update Night API. */
export class ApiError extends Error {
	/** The JSON the API answered with, when it sent any. */
	readonly body: unknown;
	/** Set when the API wants a second step first (two-step/refusal.ts). */
	readonly digest?: string;
	/** The x-request-id the API answered with, to find its log lines. */
	readonly requestId: string | null;
	readonly status: number;

	constructor(
		status: number,
		path: string,
		body?: unknown,
		requestId?: string | null
	) {
		super(refusalText(body) ?? `API error ${status}: ${path}`);
		this.name = "ApiError";
		this.status = status;
		this.body = body;
		this.digest = digestOf(body);
		this.requestId = requestId ?? null;
	}
}

/** The `error` text of an API error answer, if it has one. */
export function apiErrorText(error: unknown): string | null {
	if (!(error instanceof ApiError)) {
		return null;
	}
	if (error.digest) {
		return error.message;
	}
	const text = (error.body as { error?: unknown } | null | undefined)?.error;
	return typeof text === "string" && text ? text : null;
}

/**
 * The request did not reach the API because there is no connection. Its
 * message is plain English, so a caller that shows `error.message` tells the
 * visitor what is wrong.
 */
export class OfflineError extends Error {
	readonly path: string;

	constructor(path: string) {
		super(NEEDS_CONNECTION);
		this.name = "OfflineError";
		this.path = path;
	}
}

export function isOfflineError(error: unknown): boolean {
	return error instanceof OfflineError;
}

/**
 * True only when the API answered 404. A network failure or a 5xx is not a
 * missing page: callers rethrow those so the route shows the error state.
 */
export function isNotFoundError(error: unknown): boolean {
	return error instanceof ApiError && error.status === 404;
}
