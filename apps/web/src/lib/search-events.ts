// Lets any client component (the mobile bottom nav, empty states) open the
// global search dialog that the header owns.
export const OPEN_SEARCH_EVENT = "updatenight:open-search";

export function openSearch(): void {
	if (typeof window !== "undefined") {
		window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
	}
}
