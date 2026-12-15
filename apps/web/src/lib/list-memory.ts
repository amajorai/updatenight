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

/** Longest time from Back or Forward to the list showing again. */
const TRAVERSAL_WINDOW_MS = 60_000;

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
	window.addEventListener("popstate", () => {
		lastTraversal = { at: Date.now(), href: window.location.href };
	});
}

function loadType(): string | undefined {
	const [entry] = performance.getEntriesByType("navigation") as
		| PerformanceNavigationTiming[]
		| [];
	return entry?.type;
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
	if (lastRecall && lastRecall.href === href && now - lastRecall.at < 1000) {
		return lastRecall.memory;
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
	const memory = back ? readMemory() : null;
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
