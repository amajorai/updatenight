import "server-only";
import { headers } from "next/headers";
import { refusalText } from "../two-step/refusal";

export interface ApiAnswer {
	/** The parsed JSON body, or null when there was none. */
	body: unknown;
	/** The HTTP status, or 0 when the API did not answer. */
	status: number;
}

/**
 * Calls the API as the visitor, like `serverFetch`, but gives the status and
 * the body back instead of throwing, so a caller can show the reason of a
 * refusal. The visitor's session cookie and origin are passed on; the API
 * checks both.
 */
export async function referralApi(
	path: string,
	init?: RequestInit
): Promise<ApiAnswer> {
	const incoming = await headers();
	const outgoing = new Headers(init?.headers);
	outgoing.set("cookie", incoming.get("cookie") ?? "");
	const origin = incoming.get("origin");
	if (origin) {
		outgoing.set("origin", origin);
	}
	try {
		const response = await fetch(
			`${process.env.NEXT_PUBLIC_SERVER_URL}${path}`,
			{ ...init, headers: outgoing, cache: "no-store" }
		);
		const body: unknown = await response.json().catch(() => null);
		return { status: response.status, body };
	} catch {
		return { status: 0, body: null };
	}
}

/** The `error` text of an API answer, when it has one. */
export function apiErrorText(body: unknown): string | null {
	// Never cut: the page reads from it which second step to ask for.
	const refusal = refusalText(body);
	if (refusal) {
		return refusal;
	}
	if (body && typeof body === "object" && "error" in body) {
		const { error } = body as { error: unknown };
		return typeof error === "string" && error ? error.slice(0, 300) : null;
	}
	return null;
}
