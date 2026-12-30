/**
 * Back closes an open phone sheet (a menu drawer, a dialog drawer, a popover
 * drawer) instead of leaving the page, and Forward opens it again.
 *
 * Opening a sheet adds a history entry for the same address, marked with the
 * ids of the sheets open on it. Back or Forward closes every sheet the entry
 * it lands on does not list, and opens again the ones it does. Closing a
 * sheet any other way (a tap outside, a row, the close button) takes its
 * entry off again, so the next Back leaves the page as before.
 *
 * A page change made while a sheet's entry is on top (a link in a menu, a
 * dialog that moves on) takes that entry's place instead of stacking on it,
 * so the next Back goes straight to the page before. One sheet handing over
 * to another (a menu row that opens a dialog) does the same.
 *
 * With a `#part` in the address the browser would go to that part again on
 * Back, away from where the reader was. So the entry under a sheet is told to
 * leave the page where it is, until the sheet is closed.
 *
 * The browser is passed in, so tests can run this against a fake history.
 */

export const BACK_STEP_KEY = "unBackStep";

/** How long a link tap may take to turn into a page change. */
export const NAVIGATION_WAIT_MS = 10_000;

/** How long the browser may take to move the page after Back. */
export const SCROLL_WAIT_MS = 100;

/** One sheet, as the back steps see it. */
export interface BackStepSheet {
	/** Whether it is open now (false once it has left the page). */
	isOpen: () => boolean;
	setOpen: (open: boolean) => void;
}

type HistoryData = Record<string, unknown> | null;

/** The parts of `window` the back steps use. */
export interface BackStepHost {
	addEventListener: (
		type: "popstate",
		listener: (event: Event) => void,
		capture?: boolean
	) => void;
	document: {
		addEventListener: (
			type: "click",
			listener: (event: Event) => void,
			capture?: boolean
		) => void;
	};
	history: {
		back: () => void;
		pushState: (
			data: unknown,
			unused: string,
			url?: string | URL | null
		) => void;
		replaceState: (
			data: unknown,
			unused: string,
			url?: string | URL | null
		) => void;
		scrollRestoration?: ScrollRestoration;
		readonly state: unknown;
	};
	location: { readonly href: string };
	setTimeout: (fn: () => void, ms: number) => unknown;
}

export interface BackSteps {
	/** Lets Back and Forward open and close this sheet; returns the undo. */
	attach: (id: string, sheet: BackStepSheet) => () => void;
	/** Call when the sheet has closed, however it closed. */
	closed: (id: string) => void;
	/** Call when the sheet has opened, however it opened. */
	opened: (id: string) => void;
}

function isRecord(data: unknown): data is Record<string, unknown> {
	return typeof data === "object" && data !== null;
}

/** The ids of the sheets open on a history entry, innermost last. */
export function sheetIds(data: unknown): string[] {
	const ids = isRecord(data) ? data[BACK_STEP_KEY] : undefined;
	return Array.isArray(ids)
		? ids.filter((id): id is string => typeof id === "string")
		: [];
}

/** Whether a click is on a link that changes the page in this tab. */
export function isPageChangeClick(event: Event, here: string): boolean {
	const mouse = event as Partial<MouseEvent>;
	if (
		(mouse.button ?? 0) !== 0 ||
		mouse.metaKey ||
		mouse.ctrlKey ||
		mouse.shiftKey ||
		mouse.altKey
	) {
		return false;
	}
	const target = event.target as { closest?: (s: string) => unknown } | null;
	const link = target?.closest?.("a[href]") as
		| {
				getAttribute: (name: string) => string | null;
				hasAttribute: (name: string) => boolean;
				href: string;
				target?: string;
		  }
		| null
		| undefined;
	if (!link || link.hasAttribute("download")) {
		return false;
	}
	if (link.target && link.target !== "_self") {
		return false;
	}
	const to = new URL(link.href, here);
	const from = new URL(here);
	return to.origin === from.origin && to.href !== from.href;
}

export function createBackSteps(host: BackStepHost): BackSteps {
	const history = host.history;
	const sheets = new Map<string, BackStepSheet>();
	/** Sheets whose entry may still be on top: open ones, and closing ones. */
	const live = new Set<string>();
	/** Sheets that have just closed and whose entry is about to come off. */
	const closing = new Set<string>();
	/** Open sheets a page-changing link was tapped in. */
	const tapped = new Set<string>();
	/** Closed that way and waiting for the page change, until opened again. */
	const leaving = new Map<string, symbol>();
	/** Where the page is when this code goes back by itself (see takeOff). */
	let ownBackFrom: string | null = null;
	let installed = false;

	const topIds = () => sheetIds(history.state);
	const top = (): HistoryData =>
		isRecord(history.state) ? history.state : null;
	const sameAddress = (url: string | URL | null | undefined) =>
		url == null ||
		new URL(String(url), host.location.href).href === host.location.href;

	/** Lets the browser move the page again, once no sheet is open. */
	const freeScroll = () => {
		if (history.scrollRestoration === "manual" && topIds().length === 0) {
			history.scrollRestoration = "auto";
		}
	};

	/** Takes a closed sheet's entry off the history, quietly. */
	const takeOff = () => {
		ownBackFrom = host.location.href;
		history.back();
	};

	const onPop = () => {
		const ids = topIds();
		for (const [id, sheet] of sheets) {
			const mine = ids.includes(id);
			const open = sheet.isOpen();
			if (mine && !open) {
				sheet.setOpen(true);
			} else if (!mine && open) {
				live.delete(id);
				sheet.setOpen(false);
			}
		}
	};

	function install() {
		if (installed) {
			return;
		}
		installed = true;
		const push = history.pushState.bind(history);
		const replace = history.replaceState.bind(history);
		// A same-address replace (the router saving its own state) keeps the
		// entry marked as the sheets'.
		history.replaceState = (data, unused, url) => {
			const ids = topIds();
			if (
				ids.some((id) => live.has(id)) &&
				isRecord(data) &&
				!(BACK_STEP_KEY in data) &&
				sameAddress(url)
			) {
				replace({ ...data, [BACK_STEP_KEY]: ids }, unused, url);
				return;
			}
			replace(data, unused, url);
		};
		// A new page pushed over a sheet's entry takes the entry's place.
		history.pushState = (data, unused, url) => {
			const ids = topIds();
			const over = ids.filter((id) => live.has(id));
			const ours = isRecord(data) && BACK_STEP_KEY in data;
			if (over.length > 0 && !ours && !sameAddress(url)) {
				for (const id of over) {
					live.delete(id);
					closing.delete(id);
				}
				replace(data, unused, url);
				freeScroll();
				return;
			}
			push(data, unused, url);
		};
		// Capture runs before the router's own listener. Taking a closed
		// sheet's entry off lands on the same address, so the router need not
		// hear of it, and must not: it would drop a page change on its way.
		host.addEventListener(
			"popstate",
			(event) => {
				const from = ownBackFrom;
				ownBackFrom = null;
				// The browser moves the page only after this event.
				host.setTimeout(freeScroll, SCROLL_WAIT_MS);
				if (from !== null && host.location.href === from) {
					event.stopImmediatePropagation();
				}
			},
			true
		);
		host.addEventListener("popstate", onPop);
		// Capture: the router's link handler cancels the click's default later.
		host.document.addEventListener(
			"click",
			(event) => {
				if (!isPageChangeClick(event, host.location.href)) {
					return;
				}
				for (const [id, sheet] of sheets) {
					if (sheet.isOpen()) {
						tapped.add(id);
					}
				}
			},
			true
		);
	}

	return {
		attach(id, sheet) {
			install();
			sheets.set(id, sheet);
			return () => {
				if (sheets.get(id) === sheet) {
					sheets.delete(id);
				}
			};
		},
		opened(id) {
			install();
			live.add(id);
			closing.delete(id);
			tapped.delete(id);
			leaving.delete(id);
			const ids = topIds();
			// Back on its own entry (Forward, or a re-run of the caller's effect).
			if (ids.includes(id)) {
				return;
			}
			const last = ids.at(-1);
			// Sheets still open under this one stay listed; closed ones do not.
			const kept = ids.filter(
				(other) => live.has(other) && !closing.has(other)
			);
			const state = { ...top(), [BACK_STEP_KEY]: [...kept, id] };
			if (last !== undefined && closing.has(last)) {
				// A sheet that just closed hands its entry over to this one.
				live.delete(last);
				closing.delete(last);
				history.replaceState(state, "");
			} else {
				if (host.location.href.includes("#")) {
					history.scrollRestoration = "manual";
				}
				history.pushState(state, "");
			}
		},
		closed(id) {
			if (tapped.delete(id)) {
				// A link tapped in the sheet changes the page: its entry then
				// takes the sheet's place, so the sheet's entry stays for now.
				const from = host.location.href;
				const wait = Symbol(id);
				leaving.set(id, wait);
				host.setTimeout(() => {
					// Opened again since then: its entry belongs to that opening.
					if (leaving.get(id) !== wait) {
						return;
					}
					leaving.delete(id);
					// The link went nowhere new: take the entry off after all.
					if (topIds().at(-1) === id && host.location.href === from) {
						takeOff();
					}
					live.delete(id);
				}, NAVIGATION_WAIT_MS);
				return;
			}
			closing.add(id);
			// Deferred, so a re-run of the caller's effect does not go back while
			// the sheet is still open. A sheet taken off the page is closed too.
			host.setTimeout(() => {
				if (sheets.get(id)?.isOpen()) {
					return;
				}
				const stillClosing = closing.delete(id);
				live.delete(id);
				if (stillClosing && topIds().at(-1) === id) {
					takeOff();
				}
			}, 0);
		},
	};
}
