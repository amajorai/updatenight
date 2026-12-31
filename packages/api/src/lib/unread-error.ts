/**
 * Tells "we could not look" from "we looked and it is not there". A server
 * that is down or a timeout says nothing about what a page or a DNS record
 * holds, so a check must not take it for a missing one.
 */

/** Thrown when an address did not answer, or answered that it cannot now. */
export class UnreadError extends Error {}

/** The name or the record does not exist: that is an answer. */
const AN_ANSWER_RE = /(?:ENOTFOUND|ENODATA|ERR_INVALID_URL)$/;

/** Statuses that say "not now" and nothing about the page itself. */
export function isBusyStatus(status: number): boolean {
	return status === 429 || status >= 500;
}

/** True for an UnreadError and for the errors of the network and of DNS. */
export function isUnread(error: unknown): boolean {
	if (error instanceof UnreadError) {
		return true;
	}
	const code =
		error instanceof Error && "code" in error ? error.code : undefined;
	return typeof code === "string" && !AN_ANSWER_RE.test(code);
}
