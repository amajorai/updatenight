import { headers } from "next/headers";
import { ApiError } from "./api-error";
import { digestOf, refusalText } from "./two-step/refusal";

/**
 * How long a server render waits for an API read. The reads take well under a
 * second; when the API stalls, the route shows its error state after this
 * instead of holding the page. Writes (server actions) keep no limit, since
 * stopping one would not undo it on the API.
 */
export const SERVER_READ_TIMEOUT_MS = 8000;

/** The JSON of an error answer, or undefined when it is not JSON. */
async function errorBody(res: Response): Promise<unknown> {
	try {
		return await res.json();
	} catch {
		return;
	}
}

/**
 * The error for an answer that is not a success. When the API wants a second
 * step first, the error carries that as its text and as its digest, so it
 * reaches the page from an action that throws and from one that returns the
 * text (two-step/refusal.ts).
 */
function answerError(status: number, path: string, body: unknown): ApiError {
	const text = refusalText(body);
	if (!text) {
		return new ApiError(status, path, body);
	}
	return Object.assign(
		new ApiError(status, path, { ...(body as object), error: text }),
		{ digest: digestOf(body), message: text }
	);
}

export async function serverFetch<T>(
	path: string,
	init?: RequestInit
): Promise<T> {
	const h = await headers();
	const cookie = h.get("cookie") ?? "";
	const requestHeaders = new Headers(init?.headers);
	requestHeaders.set("cookie", cookie);
	const origin = h.get("origin");
	if (origin) {
		requestHeaders.set("origin", origin);
	}
	const method = (init?.method ?? "GET").toUpperCase();
	const isRead = method === "GET" || method === "HEAD";
	const res = await fetch(`${process.env.NEXT_PUBLIC_SERVER_URL}${path}`, {
		...init,
		headers: requestHeaders,
		cache: "no-store",
		signal:
			init?.signal ??
			(isRead ? AbortSignal.timeout(SERVER_READ_TIMEOUT_MS) : undefined),
	});
	if (!res.ok) {
		throw answerError(res.status, path, await errorBody(res));
	}
	return res.json() as T;
}
