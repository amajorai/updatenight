import {
	signVisitorAddress,
	VISITOR_ADDRESS_HEADER,
} from "@updatenight/config/visitor-address";
import { type NextRequest, NextResponse } from "next/server";

// In any case, like the rewrite of /api in next.config.ts.
const API_PATH_RE = /^\/api\//i;

/**
 * Lets a browser's API request through to the rewrite in next.config.ts with
 * the visitor's signed address, in place of whatever the browser sent under
 * that name. The API then counts the visitor, not this server. Null for
 * every other page, and while the secret is not set.
 */
export function passVisitorAddress(request: NextRequest): NextResponse | null {
	if (!API_PATH_RE.test(request.nextUrl.pathname)) {
		return null;
	}
	const signed = signVisitorAddress(request.headers);
	if (!signed) {
		return null;
	}
	const headers = new Headers(request.headers);
	headers.set(VISITOR_ADDRESS_HEADER, signed);
	return NextResponse.next({ request: { headers } });
}
