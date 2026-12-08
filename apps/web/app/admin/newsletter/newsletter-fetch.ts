import "server-only";
import { headers } from "next/headers";

/**
 * Calls of the admin newsletter API from the web server, with the admin's
 * cookie and origin, as serverFetch does. Unlike serverFetch, a refusal
 * keeps the API's own words ("Only a draft can be edited", the reason a
 * send did not start), so the page can tell the admin why.
 */

/** An answer of the API that was not a success, with a message to show. */
export class NewsletterApiError extends Error {
	readonly status: number;

	constructor(status: number, message: string) {
		super(message);
		this.name = "NewsletterApiError";
		this.status = status;
	}
}

const STATUS_MESSAGES: Record<number, string> = {
	400: "The server refused these values. Check them and try again.",
	401: "Your session has ended. Sign in again with an admin account.",
	403: "This account cannot do this. Sign in with an admin account.",
	404: "Not found. It may have been removed.",
	409: "This cannot be done in the state the issue is in.",
	413: "The file is too large for one import.",
};

/**
 * Refusals (4xx) carry words for the admin; a server failure does not,
 * except a 503 of the API, which says in counts how far an import got.
 */
const SERVER_FAILURE = 500;
const UNAVAILABLE = 503;

/** The API's own message of a refusal, or a plain one for its status. */
export async function refusalMessage(response: Response): Promise<string> {
	if (response.status < SERVER_FAILURE || response.status === UNAVAILABLE) {
		try {
			const body = (await response.json()) as { error?: unknown };
			if (typeof body.error === "string" && body.error.trim() !== "") {
				return body.error;
			}
		} catch {
			// Not JSON (a proxy error page, say): the status speaks for it.
		}
	}
	return (
		STATUS_MESSAGES[response.status] ??
		"The server could not do this right now. Try again in a minute."
	);
}

/** A request to the API as the signed-in admin; the answer as it came. */
export async function adminApiRequest(
	path: string,
	init: RequestInit = {}
): Promise<Response> {
	const incoming = await headers();
	const requestHeaders = new Headers(init.headers);
	requestHeaders.set("cookie", incoming.get("cookie") ?? "");
	const origin = incoming.get("origin");
	if (origin) {
		requestHeaders.set("origin", origin);
	}
	return await fetch(`${process.env.NEXT_PUBLIC_SERVER_URL}${path}`, {
		...init,
		headers: requestHeaders,
		cache: "no-store",
	});
}

/** The JSON answer of a request; a refusal throws NewsletterApiError. */
export async function adminApiJson<T>(
	path: string,
	init: RequestInit = {}
): Promise<T> {
	const response = await adminApiRequest(path, init);
	if (!response.ok) {
		throw new NewsletterApiError(
			response.status,
			await refusalMessage(response)
		);
	}
	return (await response.json()) as T;
}

/** A JSON body request: POST or PATCH with `body`, when there is one. */
export function jsonInit(
	method: "PATCH" | "POST",
	body?: unknown
): RequestInit {
	return body === undefined
		? { method }
		: {
				method,
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
			};
}
