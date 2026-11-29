import { type NextRequest, NextResponse } from "next/server";
import { applyReferralInvite } from "@/src/lib/referral/visit";

/**
 * An invite link, `/r/<code>`. It always sends the visitor to the home page.
 * The target is fixed, so nothing in the link can send a visitor elsewhere.
 * The first-touch cookie is set on the way, only for a code that exists and
 * only when the browser does not hold one yet. Any other text gets the same
 * redirect without a cookie. Lookups of codes are limited per address by the
 * API.
 */
export async function GET(
	request: NextRequest,
	{ params }: { params: Promise<{ code: string }> }
) {
	const { code } = await params;
	const response = new NextResponse(null, {
		status: 307,
		headers: {
			"Cache-Control": "no-store",
			Location: "/",
			"X-Robots-Tag": "noindex, nofollow",
		},
	});
	await applyReferralInvite(request, response, code);
	return response;
}
