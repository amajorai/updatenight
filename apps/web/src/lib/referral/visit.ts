// What a visit does to the `un_ref` cookie. Used by proxy.ts for `?ref=` on
// any page and by the invite route `/r/<code>`.

import {
	parseReferralPath,
	parseReferralQuery,
	REFERRAL_COOKIE,
	REFERRAL_QUERY_PARAM,
	type ReferralRef,
} from "@updatenight/types/referral";
import type { NextRequest, NextResponse } from "next/server";
import { referralCookieOptions, referralCookieToSet } from "./cookie";
import { resolveReferralCode } from "./resolve";

const INVITE_PATH_PREFIX = "/r/";

async function writeReferralCookie(
	request: NextRequest,
	response: NextResponse,
	incoming: ReferralRef | null
): Promise<void> {
	if (!incoming) {
		return;
	}
	try {
		const value = await referralCookieToSet({
			existing: request.cookies.get(REFERRAL_COOKIE)?.value,
			incoming,
			codeExists: (code) => resolveReferralCode(code, request.headers),
		});
		if (value) {
			response.cookies.set(REFERRAL_COOKIE, value, referralCookieOptions());
		}
	} catch {
		// Attribution is never worth a failed page: the visit goes on without
		// a cookie.
	}
}

/**
 * `?ref=<code>` or `?ref=badge-<slug>` on a page. Only a GET with a ref of
 * the exact shape does anything. The invite route handles its own path.
 */
export async function applyReferralQuery(
	request: NextRequest,
	response: NextResponse
): Promise<void> {
	const { pathname, searchParams } = request.nextUrl;
	if (request.method !== "GET" || pathname.startsWith(INVITE_PATH_PREFIX)) {
		return;
	}
	const ref = searchParams.get(REFERRAL_QUERY_PARAM);
	if (ref === null) {
		return;
	}
	await writeReferralCookie(request, response, parseReferralQuery(ref));
}

/** The code of an invite link, `/r/<code>`. */
export async function applyReferralInvite(
	request: NextRequest,
	response: NextResponse,
	code: string
): Promise<void> {
	await writeReferralCookie(request, response, parseReferralPath(code));
}
