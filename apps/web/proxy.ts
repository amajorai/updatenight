import { type NextRequest, NextResponse } from "next/server";
import { docsMarkdownRewrite } from "@/src/docs/lib/markdown-proxy";
import { passAskedAddress } from "@/src/lib/asked-address";
import {
	isOfflinePage,
	OFFLINE_MARKER_HEADER,
	OFFLINE_MARKER_VALUE,
} from "@/src/lib/offline/page-policy";
import { removedPhoto } from "@/src/lib/post-photo-gate";
import { applyReferralQuery } from "@/src/lib/referral/visit";
import { frameHeadersFor } from "@/src/lib/share/frame-policy";
import { passVisitorAddress } from "@/src/lib/visitor-address";

const SMALLER_COPIES = "/_next/image";

/**
 * Marks the pages that the service worker may keep on a device, and sets the
 * frame protection headers. Both decisions come from the path and the query
 * of the URL alone (a fail closed allow list), never from anything else the
 * request carries.
 *
 * The docs are pages of this app (/docs): a docs page asked for as Markdown
 * serves its Markdown copy (src/docs/lib/markdown-proxy.ts). The admin and
 * the account pages are told their own address, to come back to after a
 * sign-in (src/lib/asked-address.ts). An API request on its way to the API
 * server gets the visitor's signed address (src/lib/visitor-address.ts). A
 * smaller copy of a photo ends with the photo (src/lib/post-photo-gate.ts).
 */
export async function proxy(request: NextRequest) {
	if (request.nextUrl.pathname === SMALLER_COPIES) {
		return (await removedPhoto(request.nextUrl)) ?? NextResponse.next();
	}
	const response =
		docsMarkdownRewrite(request) ??
		passVisitorAddress(request) ??
		passAskedAddress(request);
	const { pathname, search } = request.nextUrl;
	if (request.method === "GET" && isOfflinePage(pathname, search)) {
		response.headers.set(OFFLINE_MARKER_HEADER, OFFLINE_MARKER_VALUE);
	} else {
		response.headers.delete(OFFLINE_MARKER_HEADER);
	}
	// Frame protection on every route but the embed cards (src/lib/share/frame-policy.ts).
	for (const [name, value] of Object.entries(frameHeadersFor(pathname))) {
		response.headers.set(name, value);
	}
	// First-touch referral cookie for `?ref=` (src/lib/referral/visit.ts).
	await applyReferralQuery(request, response);
	return response;
}

export const config = {
	matcher: ["/((?!_next/static|_next/image|favicon.ico).*)", "/_next/image"],
};
