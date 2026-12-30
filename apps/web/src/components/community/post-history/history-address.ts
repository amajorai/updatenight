import { addressWith } from "@/src/lib/page-address";

/**
 * The open edit history is in the address (`?history=<post id>`), so Back
 * closes it, Forward opens it again and a reload keeps it.
 */
export const HISTORY_PARAM = "history";

/** Marks a browser history entry whose edit history was opened on the page. */
const OPENED_HERE = "postHistoryOpenedHere";

export function openPostHistory(postId: string) {
	window.history.pushState(
		{ [OPENED_HERE]: true },
		"",
		addressWith({ [HISTORY_PARAM]: postId })
	);
}

export function closePostHistory() {
	// Opened here: going back closes it, so Forward opens it again.
	if (window.history.state?.[OPENED_HERE]) {
		window.history.back();
		return;
	}
	window.history.replaceState(null, "", addressWith({ [HISTORY_PARAM]: null }));
}
