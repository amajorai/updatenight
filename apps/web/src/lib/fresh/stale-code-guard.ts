// The stale-code guard: a page whose code is gone from the site (it is older
// than the deploy, or a chunk failed to load) loads again once, at once,
// since it is broken anyway. Once per build: the mark is kept in
// sessionStorage (src/lib/fresh/fresh-build.ts claimReload), so a file that stays
// missing never makes the page loop.
//
// Safari drops what a page still loads once its reader leaves it, and calls
// that a failure too. A reload would then win over the page they asked for,
// so a page that is being left waits (LEAVING_MS), and only loads again when
// it is still there after that or is opened again with Back. On the way to
// another site Safari never says that the page is left (no beforeunload): the
// Navigation API does, and without it (Safari before 26.2) every failure waits.
//
// A style file is asked for once more first (mend-styles.ts): only when that
// fails too does the page load again.
//
// It runs as an inline script at the top of every page (app/layout.tsx),
// before any of the site's code: a chunk that the page's HTML names and
// that fails to load would otherwise fail before React starts, with no
// listener of the app in place to see it.

import { isMissing } from "@/src/lib/trace/missing-styles";
import {
	claimReload,
	isBuiltCodeUrl,
	isStaleCodeError,
	type ReloadMarks,
} from "./fresh-build";
import { type StyleLink, type StylesPage, styleMender } from "./mend-styles";

const BACKSLASH = String.fromCharCode(92);

/** How long the next page may take before the old one counts as kept. */
const LEAVING_MS = 30_000;

/** How long a failure waits where nothing tells that the page is left. */
const UNSURE_MS = 5000;

/** A failed load or an error, as the window reports it. */
export interface GuardEvent {
	error?: unknown;
	message?: unknown;
	/** pageshow: the page was kept whole and is opened again with Back. */
	persisted?: unknown;
	reason?: unknown;
	target?: {
		href?: unknown;
		rel?: unknown;
		src?: unknown;
		tagName?: unknown;
	} | null;
}

/** A page about to be opened in place of this one, or a step within it. */
export interface GuardNavigation {
	destination: { sameDocument: boolean };
	downloadRequest?: string | null;
}

/** What the guard uses of the page's window. */
export interface GuardWindow {
	addEventListener: (
		type: "beforeunload" | "error" | "pageshow" | "unhandledrejection",
		listener: (event: GuardEvent) => void,
		capture?: boolean
	) => void;
	document: StylesPage;
	location: { origin: string; reload: () => void };
	/** Newer browsers only. */
	navigation?: {
		addEventListener: (
			type: "navigate",
			listener: (event: GuardNavigation) => void
		) => void;
	};
	readonly sessionStorage: ReloadMarks;
	setTimeout: (run: () => void, ms: number) => unknown;
	/** Whether the reader is on the way out, for a page cut short (cut-page.ts). */
	unLeaving?: () => boolean;
}

/**
 * Listens for code of this build that fails to load and loads the page
 * again once. Uses nothing outside its own body and its arguments: its text
 * is the inline script (staleCodeGuardScript).
 */
export function staleCodeGuard(
	win: GuardWindow,
	build: string,
	claim: typeof claimReload,
	isStale: typeof isStaleCodeError,
	isBuilt: typeof isBuiltCodeUrl,
	mender: typeof styleMender,
	isMissingStyle: typeof isMissing,
	leavingMs: number,
	unsureMs: number
): void {
	const styles = mender(win.location.origin, isBuilt, isMissingStyle);
	let leaving = false;
	let times = 0;
	let failed = false;
	win.unLeaving = () => leaving;
	const reload = () => {
		if (leaving) {
			failed = true;
			return;
		}
		let marks: ReloadMarks;
		try {
			marks = win.sessionStorage;
		} catch {
			return;
		}
		if (claim(marks, { build, kind: "stale-code" })) {
			win.location.reload();
		}
	};
	const failure = () => {
		if (win.navigation) {
			reload();
		} else {
			win.setTimeout(reload, unsureMs);
		}
	};
	const stayed = () => {
		leaving = false;
		if (failed) {
			failed = false;
			reload();
		}
	};
	const leave = () => {
		leaving = true;
		times += 1;
		const time = times;
		win.setTimeout(() => {
			if (time === times) {
				stayed();
			}
		}, leavingMs);
	};
	win.addEventListener("beforeunload", leave);
	win.navigation?.addEventListener("navigate", (event) => {
		if (!(event.destination.sameDocument || event.downloadRequest)) {
			leave();
		}
	});
	// Safari also calls a page shown for the first time when it drops what the
	// page still loads for the next one: its reader is on the way out then.
	win.addEventListener("pageshow", (event) => {
		// All that the page asked for is here or lost by now, and a style file
		// can be lost without an error event.
		styles.mendAll(win.document);
		if (event.persisted) {
			stayed();
		}
	});
	// Capture: a script or style that fails to load does not bubble.
	win.addEventListener(
		"error",
		(event) => {
			const { target } = event;
			const tag = typeof target?.tagName === "string" ? target.tagName : "";
			let file: unknown = null;
			if (tag.toUpperCase() === "SCRIPT") {
				file = target?.src;
			} else if (tag.toUpperCase() === "LINK") {
				file = target?.href;
				if (typeof file === "string" && styles.mend(target as StyleLink)) {
					return;
				}
			}
			if (
				(typeof file === "string" && isBuilt(file, win.location.origin)) ||
				isStale(event.error) ||
				isStale(event.message)
			) {
				failure();
			}
		},
		true
	);
	win.addEventListener("unhandledrejection", (event) => {
		if (isStale(event.reason)) {
			failure();
		}
	});
}

/** The inline script that starts the guard for a build. */
export function staleCodeGuardScript(build: string): string {
	const id = JSON.stringify(build).replaceAll("<", `${BACKSLASH}u003c`);
	return `(${staleCodeGuard.toString()})(window,${id},${claimReload.toString()},${isStaleCodeError.toString()},${isBuiltCodeUrl.toString()},${styleMender.toString()},${isMissing.toString()},${LEAVING_MS},${UNSURE_MS});`;
}
