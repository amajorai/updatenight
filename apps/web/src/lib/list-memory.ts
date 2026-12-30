/**
 * Where a reader was in a list that loads more pages as they scroll: how
 * many pages were on screen and how far down they were. Kept per address in
 * this tab (sessionStorage), so Back, Forward and a reload bring the reader
 * back to the same card instead of the first page at the top.
 */
export interface ListMemory {
	/** The last page on screen; the first page the server sends is 1 or more. */
	pages: number;
	/** How far the list's scroll area was scrolled, in pixels. */
	top: number;
}

const PREFIX = "un:list:";
const ROW_PREFIX = "un:row:";

/** Longest time from Back or Forward to the list showing again. */
const TRAVERSAL_WINDOW_MS = 60_000;

/** How long an answer about one arrival stands. */
const ANSWER_MS = 1000;

/** The address a list remembers itself under: path and query, no hash. */
export function listMemoryKey(location: {
	pathname: string;
	search: string;
}): string {
	return `${PREFIX}${location.pathname}${location.search}`;
}

/** A stored memory, or null when there is none or it is not one. */
export function parseListMemory(raw: string | null): ListMemory | null {
	if (!raw) {
		return null;
	}
	try {
		const value = JSON.parse(raw) as Partial<ListMemory> | null;
		const pages = value?.pages;
		const top = value?.top;
		if (
			typeof pages !== "number" ||
			typeof top !== "number" ||
			!Number.isInteger(pages) ||
			pages < 1 ||
			!Number.isFinite(top) ||
			top < 0
		) {
			return null;
		}
		return { pages, top };
	} catch {
		return null;
	}
}

/**
 * The pages to load again to come back to `memory`: those after the one the
 * server sent (`page`), up to the last one there is (`pages`).
 */
export function pagesToRestore(
	memory: ListMemory | null,
	page: number,
	pages: number
): number[] {
	if (!memory) {
		return [];
	}
	const last = Math.min(memory.pages, pages);
	const list: number[] = [];
	for (let next = page + 1; next <= last; next++) {
		list.push(next);
	}
	return list;
}

/** How this page came to show: what the browser and the router report. */
export interface ArrivalSignals {
	/** The address now. */
	href: string;
	/** The address of the document the browser loaded. */
	initialHref: string;
	/** When the last Back or Forward in this document happened, and to where. */
	lastTraversal: { at: number; href: string } | null;
	/** The browser's navigation type of that document ("reload", ...). */
	loadType: string | undefined;
	/** The document's own arrival was already used by a list. */
	loadUsed: boolean;
	now: number;
}

/**
 * Whether the reader came back to this address rather than opening it: by
 * Back or Forward inside the site, or by a reload or Back into a document the
 * browser loaded again. A link click opens the list at its start.
 */
export function cameBack(signals: ArrivalSignals): boolean {
	const traversal = signals.lastTraversal;
	if (
		traversal &&
		traversal.href === signals.href &&
		signals.now - traversal.at <= TRAVERSAL_WINDOW_MS
	) {
		return true;
	}
	return (
		!signals.loadUsed &&
		signals.href === signals.initialHref &&
		(signals.loadType === "reload" || signals.loadType === "back_forward")
	);
}

let lastTraversal: { at: number; href: string } | null = null;
let loadUsed = false;
let initialHref = "";

if (typeof window !== "undefined") {
	initialHref = window.location.href;
	const traversed = () => {
		lastTraversal = { at: Date.now(), href: window.location.href };
	};
	// The router listens to popstate too, and React can draw the page it goes
	// back to before the next listener is called. Capture puts this one first
	// in Safari, but not in Chrome, which calls the listeners on the window in
	// the order they were added. The Navigation API tells it before popstate.
	window.addEventListener("popstate", traversed, { capture: true });
	if ("navigation" in window) {
		window.navigation.addEventListener("currententrychange", (event) => {
			if (event.navigationType === "traverse") {
				traversed();
			}
		});
	}
}

function loadType(): string | undefined {
	const [entry] = performance.getEntriesByType("navigation") as
		| PerformanceNavigationTiming[]
		| [];
	return entry?.type;
}

let lastArrival: { at: number; back: boolean; href: string } | null = null;

/**
 * Whether the reader came back to the list at the current address. The parts
 * of one page (the list, a sideways row) ask one after the other and get the
 * same answer.
 */
function arrivedBack(href: string, now: number): boolean {
	if (
		lastArrival &&
		lastArrival.href === href &&
		now - lastArrival.at < ANSWER_MS
	) {
		return lastArrival.back;
	}
	const back = cameBack({
		href,
		initialHref,
		lastTraversal,
		loadType: loadType(),
		loadUsed,
		now,
	});
	loadUsed = true;
	lastArrival = { at: now, back, href };
	return back;
}

let lastRecall: { at: number; href: string; memory: ListMemory | null } | null =
	null;

function readMemory(): ListMemory | null {
	try {
		return parseListMemory(
			window.sessionStorage.getItem(listMemoryKey(window.location))
		);
	} catch {
		// Storage can be off (private modes, policies): start at the top.
		return null;
	}
}

/**
 * What this tab remembers of the list at the current address, when the
 * reader came back to it; null when they opened it fresh. A list that
 * mounts twice at once (React's development checks) gets the same answer.
 */
export function recallListMemory(): ListMemory | null {
	const href = window.location.href;
	const now = Date.now();
	if (
		lastRecall &&
		lastRecall.href === href &&
		now - lastRecall.at < ANSWER_MS
	) {
		return lastRecall.memory;
	}
	const memory = arrivedBack(href, now) ? readMemory() : null;
	lastRecall = { at: now, href, memory };
	return memory;
}

/** Keeps where the reader is in the list at the current address. */
export function rememberList(memory: ListMemory): void {
	try {
		window.sessionStorage.setItem(
			listMemoryKey(window.location),
			JSON.stringify({ pages: memory.pages, top: Math.round(memory.top) })
		);
	} catch {
		// Full or off: the list still works, it just starts over next time.
	}
}

/** A stored card (2.5 is halfway the third), or 0 when it is not one. */
export function parseRowCard(raw: string | null): number {
	const card = Number(raw);
	return Number.isFinite(card) && card > 0 ? card : 0;
}

/**
 * Where a reader was in a list that is one sideways row (every list on a
 * phone, and the first view on a computer): the card at its left edge.
 */
export const listRowPlace = {
	/** The card to open the row at; the first one for who opened it fresh. */
	recall(): number {
		const { href, pathname, search } = window.location;
		const key = `${ROW_PREFIX}${pathname}${search}`;
		try {
			if (arrivedBack(href, Date.now())) {
				return parseRowCard(window.sessionStorage.getItem(key));
			}
			window.sessionStorage.removeItem(key);
		} catch {
			// Storage is off: the row opens at its start.
		}
		return 0;
	},
	remember(card: number): void {
		const { pathname, search } = window.location;
		try {
			window.sessionStorage.setItem(
				`${ROW_PREFIX}${pathname}${search}`,
				String(card)
			);
		} catch {
			// Full or off: the row still works, it just starts over next time.
		}
	},
};
