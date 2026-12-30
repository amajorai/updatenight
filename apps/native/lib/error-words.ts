/** What fetch says when the phone has no connection, on every platform. */
const CONNECTION_RE =
	/network|fetch|connection|offline|timed? ?out|load failed|aborted/i;

/** Tries after the first one, for faults that can pass by themselves. */
const MAX_RETRIES = 2;

/** The status of an API error answer, or null when no answer came. */
function statusOf(error: unknown): number | null {
	if (typeof error !== "object" || error === null) {
		return null;
	}
	const { status } = error as { status?: unknown };
	return typeof status === "number" ? status : null;
}

function isAbort(error: unknown): boolean {
	return error instanceof Error && error.name === "AbortError";
}

/** Whether the API said that the asked post, story or entry is not there. */
export function isGone(error: unknown): boolean {
	return statusOf(error) === 404;
}

/**
 * Whether asking again can help: not when the API refused the question, and
 * not after a wait that already took the whole time limit.
 */
export function shouldRetry(failures: number, error: unknown): boolean {
	const status = statusOf(error);
	const refused = status !== null && status >= 400 && status < 500;
	return !(refused || isAbort(error)) && failures < MAX_RETRIES;
}

/** A failed request in plain words. The API's own words stay when it has some. */
export function errorWords(error: unknown): string {
	const status = statusOf(error);
	const message = error instanceof Error ? error.message : "";
	if (status === 401) {
		return "Your sign-in has ended. Please sign in again.";
	}
	if (status === 404) {
		return "This is not here any more.";
	}
	if (status !== null && status >= 500) {
		return "Update Night has a problem right now. Please try again in a moment.";
	}
	if (status !== null && message) {
		return message;
	}
	if (status === null && (isAbort(error) || CONNECTION_RE.test(message))) {
		return "Could not reach Update Night. Check your connection and try again.";
	}
	return "Something went wrong. Please try again.";
}
