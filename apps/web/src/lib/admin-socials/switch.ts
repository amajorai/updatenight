/**
 * The switch of the admin Socials page (#139), on the web server. Off unless
 * exactly "true"; read on the running server, never a NEXT_PUBLIC value.
 * Turn it on only once the API serves /api/admin/socials; even then the page
 * and its link stay hidden while the API does not answer there.
 */
export const ADMIN_SOCIALS_ENV = "TREG_SOCIALS_ENABLED";

export function adminSocialsSwitchOn(
	value: string | undefined = process.env[ADMIN_SOCIALS_ENV]
): boolean {
	return value === "true";
}
