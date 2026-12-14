// The id of the last API answer this page got (its X-Request-Id header). An
// error report sends it along, so the server's log lines of the request
// that came just before an error are one search away.

import { isRequestId, REQUEST_ID_HEADER } from "@updatenight/config/request-id";

let last: string | null = null;

/** Notes the request id of an API answer, when it carries a good one. */
export function noteRequestId(value: string | null | undefined): string | null {
	if (isRequestId(value)) {
		last = value;
		return value;
	}
	return null;
}

/** Notes the request id of a fetch answer and gives it back. */
export function noteResponse(response: Response): string | null {
	return noteRequestId(response.headers.get(REQUEST_ID_HEADER));
}

/** The id of the last API answer, or null before the first one. */
export function lastRequestId(): string | null {
	return last;
}
