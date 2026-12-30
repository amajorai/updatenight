/**
 * What a route handler of the admin newsletter checks itself, before it
 * reads or forwards anything. A page has the admin layout in front of it; a
 * route handler has not, so without this check anyone could make the web
 * server read a large body or open a call to the API. The API checks the
 * admin role again for every call.
 */
import { getServerSession } from "@/src/lib/auth-server";
import { canAccessAdmin } from "../access";
import { statusMessage } from "./refusal-words";

const NO_STORE = { "Cache-Control": "no-store" };

function refusal(status: 401 | 403 | 503, format: "json" | "text"): Response {
	const message = statusMessage(status);
	return format === "json"
		? Response.json({ error: message }, { status, headers: NO_STORE })
		: new Response(message, {
				status,
				headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" },
			});
}

/**
 * Null for a signed-in admin (the check of the admin layout: the session of
 * the request's cookie, read from the auth server). Otherwise the answer to
 * give at once: 401 without a session, 403 for any other account, 503 when
 * the session could not be checked. Nothing of the request's body is read.
 */
export async function adminRouteRefusal(
	format: "json" | "text" = "json"
): Promise<Response | null> {
	const session = await getServerSession().catch(() => undefined);
	if (session === undefined) {
		return refusal(503, format);
	}
	if (!session?.user) {
		return refusal(401, format);
	}
	if (!canAccessAdmin(session.user.role)) {
		return refusal(403, format);
	}
	return null;
}

/**
 * The longest body the import upload takes: an 8 MB list as JSON, with room
 * for its escapes. It sits under 10 MB on purpose. Next hands a route behind
 * the proxy only the first 10 MB of a body (middlewareClientMaxBodySize), so
 * a longer one would arrive cut off; with the limit under that, it is
 * refused with 413 and never passed on as a damaged list.
 */
export const IMPORT_BODY_LIMIT_BYTES = 9.5 * 1024 * 1024;

/** True when the request says its body is longer than `maxBytes`. */
export function declaresMoreThan(request: Request, maxBytes: number): boolean {
	return Number(request.headers.get("content-length") ?? "0") > maxBytes;
}

/**
 * The body of a request as text, or null when it is longer than `maxBytes`.
 * The body is read piece by piece and dropped at the limit, so a body sent
 * in chunks without a length is never held past it.
 */
export async function readBodyCapped(
	request: Request,
	maxBytes: number
): Promise<string | null> {
	if (!request.body) {
		return "";
	}
	const reader = request.body.getReader();
	const decoder = new TextDecoder();
	let text = "";
	let read = 0;
	let piece = await reader.read();
	while (!piece.done) {
		read += piece.value.byteLength;
		if (read > maxBytes) {
			await reader.cancel().catch(() => undefined);
			return null;
		}
		text += decoder.decode(piece.value, { stream: true });
		piece = await reader.read();
	}
	return text + decoder.decode();
}
