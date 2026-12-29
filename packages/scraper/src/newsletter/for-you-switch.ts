/**
 * The switch of the For You edition, a weekly email with the tools and
 * stories that fit what a member saved, picked and read on the site. Off
 * unless the server sets it to exactly "true". While it is off nobody is
 * offered the edition, no issue of it is made and none is sent. While it is
 * on, only members who turned it on in their settings get it.
 */
export const NEWSLETTER_FOR_YOU_ENV = "NEWSLETTER_FOR_YOU_ENABLED";

export const FOR_YOU_SWITCH_OFF = `The For You edition is off (${NEWSLETTER_FOR_YOU_ENV})`;

export function forYouEnabled(
	env: Record<string, string | undefined> = process.env
): boolean {
	return env[NEWSLETTER_FOR_YOU_ENV]?.trim() === "true";
}
