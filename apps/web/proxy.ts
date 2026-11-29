import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import {
	isOfflinePage,
	OFFLINE_MARKER_HEADER,
	OFFLINE_MARKER_VALUE,
} from "@/src/lib/offline/page-policy";

/**
 * Marks the pages that the service worker may keep on a device. The decision
 * comes from the path and the query of the URL alone (a fail closed allow
 * list), never from anything else the request carries.
 */
export function proxy(request: NextRequest) {
	const response = NextResponse.next();
	const { pathname, search } = request.nextUrl;
	if (request.method === "GET" && isOfflinePage(pathname, search)) {
		response.headers.set(OFFLINE_MARKER_HEADER, OFFLINE_MARKER_VALUE);
	} else {
		response.headers.delete(OFFLINE_MARKER_HEADER);
	}
	return response;
}

export const config = {
	matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
