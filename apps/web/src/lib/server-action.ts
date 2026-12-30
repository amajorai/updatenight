import { revalidatePath } from "next/cache";
import { ApiError, problemText } from "@/src/lib/api-error";
import { serverFetch } from "@/src/lib/server-api";

/**
 * After a change, drops the pages the browser's router kept, so Back and
 * Forward ask the server again instead of showing them from before the
 * change. Only works inside a server action; elsewhere (tests) it does
 * nothing.
 */
export function forgetKeptPages() {
	try {
		revalidatePath("/", "layout");
	} catch {
		// Not in a server action: there is no router to tell.
	}
}

/** What an admin server action hands back to the page. */
export interface ActionResult {
	error?: string;
	ok: boolean;
}

/** The message of a thrown Error, or `fallback` for anything else. */
export function errorMessage(error: unknown, fallback: string): string {
	return error instanceof Error ? error.message : fallback;
}

/**
 * What the page says when an action failed: the API's own reason when it gave
 * one, else `fallback` for an API error, whose message is only an address.
 */
export function actionProblem(error: unknown, fallback: string): string {
	return error instanceof ApiError
		? problemText(error, fallback)
		: errorMessage(error, fallback);
}

type FormatError = (error: unknown, fallback: string) => string;

/**
 * Runs a server call and reports it as `{ ok: true, ...extra }` with the
 * fields the call returns, or as `{ ok: false, error }` when it throws.
 * `formatError` turns the throw into the message (default: actionProblem).
 */
export async function runActionWith<Extra extends object>(
	fallback: string,
	call: () => Promise<Extra>,
	formatError: FormatError = actionProblem
): Promise<ActionResult & Partial<Extra>> {
	try {
		const extra = await call();
		forgetKeptPages();
		return { ok: true, ...extra };
	} catch (error) {
		return { ok: false, error: formatError(error, fallback) } as ActionResult &
			Partial<Extra>;
	}
}

/** Like runActionWith, for a call whose answer the page does not need. */
export function runAction(
	fallback: string,
	call: () => Promise<unknown>,
	formatError: FormatError = actionProblem
): Promise<ActionResult> {
	return runActionWith(
		fallback,
		async () => {
			await call();
			return {};
		},
		formatError
	);
}

/** Sends `body` as JSON with `method` to an API path, with the visitor's cookie. */
export function sendJson<T = unknown>(
	path: string,
	method: "PATCH" | "POST" | "PUT",
	body: unknown
): Promise<T> {
	return serverFetch<T>(path, {
		method,
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

/** Reads a list from an API path; an empty list when the call fails. */
export async function fetchListOrEmpty<T>(path: string): Promise<T[]> {
	try {
		return await serverFetch<T[]>(path);
	} catch {
		return [];
	}
}
