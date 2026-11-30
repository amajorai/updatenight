/**
 * The referral code to put on share links as `ref`, or null when there is
 * none. Null for now: the referral branch fills this in with the signed-in
 * visitor's own code. Every share link reads it through here, so nothing else
 * changes when it does.
 */
export function getShareRef(): string | null {
	return null;
}
