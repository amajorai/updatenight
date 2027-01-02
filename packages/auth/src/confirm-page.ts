import { getSafeRedirectPath } from "./redirect";

/**
 * The page of the web app that the confirmation mail opens. The link of
 * better-auth confirms as soon as it is opened, and mail scanners open links.
 * This page waits for a person to press its button, and says what happens to
 * the password before they do.
 */
export const CONFIRM_EMAIL_PAGE = "/confirm-email";

/** The path of an address on the web app; undefined for home or elsewhere. */
function pathOnSite(
	address: string | null,
	webOrigin: string
): string | undefined {
	if (!address) {
		return;
	}
	try {
		const site = new URL(webOrigin).origin;
		const url = new URL(address, site);
		const path = getSafeRedirectPath(`${url.pathname}${url.search}`);
		return url.origin === site && path !== "/" ? path : undefined;
	} catch {
		return;
	}
}

/**
 * The address for the mail, from the link better-auth made: the same token,
 * and in `next` the page to go on to, when the link had one of this site.
 */
export function confirmPageUrl(link: string, webOrigin: string): string {
	const asked = new URL(link).searchParams;
	const page = new URL(CONFIRM_EMAIL_PAGE, webOrigin);
	page.searchParams.set("token", asked.get("token") ?? "");
	const next = pathOnSite(asked.get("callbackURL"), webOrigin);
	if (next) {
		page.searchParams.set("next", next);
	}
	return page.href;
}
