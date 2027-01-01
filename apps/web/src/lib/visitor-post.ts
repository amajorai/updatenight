import {
	signVisitorAddress,
	VISITOR_ADDRESS_HEADER,
} from "@updatenight/config/visitor-address";
import {
	countryToSend,
	VISITOR_COUNTRY_HEADER,
} from "@updatenight/config/visitor-country";

/**
 * The JSON of a small POST body, or undefined when it is not JSON. Another
 * type is refused: a page of another site can send plain text here with no
 * question asked, and so add counts in the name of its visitors.
 */
export async function jsonOf(request: Request): Promise<unknown> {
	if (!request.headers.get("content-type")?.includes("application/json")) {
		return;
	}
	try {
		return await request.json();
	} catch {
		return;
	}
}

/**
 * Sends one count (a view or a share) to the API for the visitor who asked.
 * The API tells visitors apart by their account, else by their network
 * address. Without the address it would only see this Next server, and every
 * anonymous visitor would collapse into one; the signed one is the address
 * the API can trust. It also gets the browser's name,
 * by which it leaves out bots, and the country. A failed count is dropped: the
 * page works whether or not it is counted.
 */
export async function postForVisitor(
	visitor: Headers,
	path: string,
	body?: unknown
): Promise<void> {
	const headers = new Headers({
		cookie: visitor.get("cookie") ?? "",
		"user-agent": visitor.get("user-agent") ?? "",
		[VISITOR_COUNTRY_HEADER]: countryToSend(visitor),
	});
	const origin = visitor.get("origin");
	if (origin) {
		headers.set("origin", origin);
	}
	const address =
		visitor.get("x-forwarded-for") ?? visitor.get("x-real-ip") ?? "";
	if (address) {
		headers.set("x-forwarded-for", address);
	}
	const signed = signVisitorAddress(visitor);
	if (signed) {
		headers.set(VISITOR_ADDRESS_HEADER, signed);
	}
	if (body !== undefined) {
		headers.set("content-type", "application/json");
	}
	try {
		await fetch(`${process.env.NEXT_PUBLIC_SERVER_URL}${path}`, {
			body: body === undefined ? undefined : JSON.stringify(body),
			cache: "no-store",
			headers,
			method: "POST",
		});
	} catch {
		// non-fatal, this one is not counted
	}
}
