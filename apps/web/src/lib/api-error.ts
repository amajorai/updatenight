/** An HTTP error answer from the Update Night API. */
export class ApiError extends Error {
	readonly status: number;

	constructor(status: number, path: string) {
		super(`API error ${status}: ${path}`);
		this.name = "ApiError";
		this.status = status;
	}
}

/**
 * True only when the API answered 404. A network failure or a 5xx is not a
 * missing page: callers rethrow those so the route shows the error state.
 */
export function isNotFoundError(error: unknown): boolean {
	return error instanceof ApiError && error.status === 404;
}
