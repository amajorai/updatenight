// What the page was doing when React gave up on a part of it (error #419).
// React says only that the server did not finish the part, so an error report
// carries this too (see report-client-error.ts). Nothing here is about the
// visitor or what the page shows.

import type { ClientErrorPageState } from "@updatenight/config/client-error";

/** React's error for a part of the page the server did not finish. */
const UNFINISHED_PART = /Minified React error #419\b/;
/** The comment React leaves in the page for a part that is still to come. */
const WAITING_MARK = "$?";
/** NodeFilter.SHOW_COMMENT. */
const COMMENTS = 128;

type MarkedPage = Pick<Document, "createTreeWalker" | "readyState">;
type WatchedPage = MarkedPage &
	Pick<Document, "addEventListener" | "removeEventListener">;

let waitingAtEnd: boolean | null = null;

/** True for the error React throws for a part the server did not finish. */
export function isUnfinishedPart(message: string): boolean {
	return UNFINISHED_PART.test(message);
}

/** True while a part of `page` has not come from the server. */
function isPartWaiting(page: MarkedPage): boolean {
	const comments = page.createTreeWalker(page as Document, COMMENTS);
	while (comments.nextNode()) {
		if (comments.currentNode.nodeValue === WAITING_MARK) {
			return true;
		}
	}
	return false;
}

/**
 * Notes, once, whether a part was still waiting when the page ended. React
 * takes the mark of a part out of the page before it reports the error, so at
 * the report it is too late to look. Gives back how to stop watching.
 */
export function watchPageEnd(page: WatchedPage = document): () => void {
	function stop() {
		page.removeEventListener("readystatechange", note);
	}
	function note() {
		if (page.readyState === "loading") {
			return;
		}
		waitingAtEnd ??= isPartWaiting(page);
		stop();
	}
	page.addEventListener("readystatechange", note);
	note();
	return stop;
}

/**
 * What the browser got of the page itself: whether the answer ended, and how
 * many bytes it held. A page cut short on its way also ends, only smaller.
 */
function pageAnswer(): Pick<ClientErrorPageState, "loaded" | "receivedBytes"> {
	const [entry] = performance.getEntriesByType("navigation");
	if (!entry) {
		return { loaded: null, receivedBytes: null };
	}
	const { decodedBodySize, responseEnd } = entry as PerformanceNavigationTiming;
	const loaded = responseEnd > 0;
	return { loaded, receivedBytes: loaded ? decodedBodySize : null };
}

/** The state of `page` right now; null where there is no page. */
export function pageState(
	page: MarkedPage | undefined = globalThis.document
): ClientErrorPageState | null {
	if (!page) {
		return null;
	}
	return {
		...pageAnswer(),
		partWaiting: isPartWaiting(page),
		partWaitingAtEnd: waitingAtEnd,
		readyState: page.readyState,
	};
}

/** Forgets how the page ended (tests). */
export function resetPageEnd(): void {
	waitingAtEnd = null;
}
