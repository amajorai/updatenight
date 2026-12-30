import { type NextRequest, NextResponse } from "next/server";

/**
 * The address of the admin page that is asked for, on its way from proxy.ts
 * to app/admin/layout.tsx: a layout does not know its own address, and a
 * signed-out admin has to come back to it. It says where to go back to, never
 * who may see what.
 */
export const ADMIN_ADDRESS_HEADER = "x-admin-address";

/**
 * Lets a request through; one for the admin area carries its own address
 * along, in place of whatever the browser sent under that name.
 */
export function passAdminAddress(request: NextRequest): NextResponse {
	const { pathname, search } = request.nextUrl;
	if (!(pathname === "/admin" || pathname.startsWith("/admin/"))) {
		return NextResponse.next();
	}
	const headers = new Headers(request.headers);
	headers.set(ADMIN_ADDRESS_HEADER, pathname + search);
	return NextResponse.next({ request: { headers } });
}
