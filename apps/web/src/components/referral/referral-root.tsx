import {
	parseReferralCookie,
	REFERRAL_COOKIE,
} from "@updatenight/types/referral";
import { cookies } from "next/headers";
import { ReferralVisitor } from "./referral-visitor";
import { ShareRefSync } from "./share-ref-sync";

/**
 * The referral parts of every page, mounted once in the root layout above
 * the header: the share ref of a signed-in visitor, and, for a browser that
 * holds a valid `un_ref` cookie, the invite banner or the hand-over of the
 * cookie after sign-in. Only whether the cookie names a code is passed to
 * the browser, never its text. Without the cookie this costs no request.
 */
export async function ReferralRoot() {
	const ref = parseReferralCookie(
		(await cookies()).get(REFERRAL_COOKIE)?.value
	);
	return (
		<>
			<ShareRefSync />
			{ref ? <ReferralVisitor invited={ref.kind === "code"} /> : null}
		</>
	);
}
