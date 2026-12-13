/**
 * The token of an email link, and how it leaves the address bar. The pages
 * behind an email link (confirm, unsubscribe, settings) read the token once,
 * keep it in the page's own state, and take it out of the address. Nothing
 * here stores the token anywhere.
 *
 * What that does, as seen in Chromium 148 on the three pages of the dev app
 * (6 Dec 2026): the address bar and the back and forward list of the tab
 * hold the page without the token from then on, so a bookmark made on the
 * page, a shared screen and anything else that reads the address get no
 * token. A reload or the back button opens the page without it, and the
 * page says so (LinkNeeded) instead of calling the link broken.
 *
 * What it does not do: the browser's own history list (the file of the
 * profile that its History page is read from) wrote the first address down
 * when the link was opened, and in the same run kept that row with the
 * token beside the row without it. A page cannot take a row out of that
 * list.
 */

/** The part of the window that holds the address of the page. */
export interface AddressBar {
	history: Pick<History, "replaceState">;
	location: Pick<Location, "pathname" | "search">;
}

/** The token in the query of an address; "" when it has none. */
export function linkToken(search: string): string {
	return new URLSearchParams(search).get("token") ?? "";
}

/**
 * The token the page works with: the one in the address when it has one,
 * else the one the page already holds. An address without a token never
 * clears the held one, because the page itself took it out.
 */
export function currentToken(inAddress: string, held: string): string {
	return inAddress || held;
}

/**
 * Replaces the address of the page by its path alone when the query holds a
 * token. It replaces the history entry and adds none, so the back button
 * does not lead to an address with the token. True when it changed the
 * address.
 */
export function takeTokenOut(bar: AddressBar): boolean {
	if (!linkToken(bar.location.search)) {
		return false;
	}
	bar.history.replaceState(null, "", bar.location.pathname);
	return true;
}
