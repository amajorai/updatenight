import { PublicFetchError } from "../component-libraries-fetch.ts";

const GONE = new Set([404, 410]);

/**
 * Whether a failed request says nothing about the page: a timeout, a server
 * error, a limit or a refusal. A page that is gone, that sends us elsewhere
 * or that is something else did answer.
 */
export function isUnread(error: unknown): boolean {
	if (!(error instanceof PublicFetchError)) {
		return true;
	}
	return error.code === "http"
		? !GONE.has(error.status ?? 0)
		: error.code === "dns";
}
