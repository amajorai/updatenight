import { type NextRequest, NextResponse } from "next/server";

/**
 * The address of the private page that is asked for, on its way from proxy.ts
 * to app/admin/layout.tsx and app/account/layout.tsx: a layout does not know
 * its own address, and a signed-out person has to come back to it. It says
 * where to go back to, never who may see what.
 */
export const ASKED_ADDRESS_HEADER = "x-asked-address";

/** The areas whose layout sends a signed-out person to sign in. */
const PRIVATE_PAGE = /^\/(?:admin|account)(?:\/|$)/;

/**
 * Lets a request through; one for a private area carries its own address
 * along, in place of whatever the browser sent under that name.
 */
export function passAskedAddress(request: NextRequest): NextResponse {
	const { pathname, search } = request.nextUrl;
	if (!PRIVATE_PAGE.test(pathname)) {
		return NextResponse.next();
	}
	const headers = new Headers(request.headers);
	headers.set(ASKED_ADDRESS_HEADER, pathname + search);
	return NextResponse.next({ request: { headers } });
}
