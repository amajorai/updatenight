import {
	signVisitorAddress,
	VISITOR_ADDRESS_HEADER,
} from "@updatenight/config/visitor-address";

// The headers of the search request this Next server sends to the API on
// behalf of the visitor of the search page.

interface VisitorHeaders {
	get(name: string): string | null;
}

export function searchRequestHeaders(
	visitor: VisitorHeaders,
	serverUrl: string | undefined
): Record<string, string> {
	const headers: Record<string, string> = {
		"Content-Type": "application/json",
		Origin: new URL(serverUrl ?? "http://localhost:3000").origin,
	};
	const cookie = visitor.get("cookie");
	if (cookie) {
		headers.cookie = cookie;
	}
	// The API limits searches per caller: the account when signed in, the
	// network address otherwise. Without the address of the visitor, every
	// visitor of this page would count as one caller, this Next server, and
	// one of them could use up the limit of all. Same forwarding as the view
	// counter (src/lib/visitor-post.ts), signed too.
	const address =
		visitor.get("x-forwarded-for")?.trim() || visitor.get("x-real-ip")?.trim();
	if (address) {
		headers["x-forwarded-for"] = address;
	}
	const signed = signVisitorAddress(visitor);
	if (signed) {
		headers[VISITOR_ADDRESS_HEADER] = signed;
	}
	return headers;
}
