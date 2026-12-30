/**
 * The address of the page with some of its query changed (null removes), for
 * a sheet or a tab that lives in it. Browser only.
 */
export function addressWith(changes: Record<string, string | null>): string {
	const url = new URL(window.location.href);
	for (const [key, value] of Object.entries(changes)) {
		if (value === null) {
			url.searchParams.delete(key);
		} else {
			url.searchParams.set(key, value);
		}
	}
	return `${url.pathname}${url.search}${url.hash}`;
}
