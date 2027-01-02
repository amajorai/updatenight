// A page that was cut short on its way to the browser. The server sends a
// page in parts; when the connection ends in the middle of its data, React
// gives up with "Connection closed" and the error screen comes in place of
// the page. Nothing is wrong with the page itself, so it loads again once by
// itself (src/components/cut-page.tsx). The rules are here, with no browser
// or React in them, so they are tested on their own.

import type { ReloadMarks } from "./fresh-build";

/** How long a page that was loaded again stays as it is when cut again. */
export const CUT_AGAIN_MS = 10 * 60_000;

/** React error 412: in full in development, as a number on the live site. */
const CUT_PAGE = /^Connection closed\.?$|^Minified React error #412;/;

/** Whether an error says that the page was cut in the middle of its data. */
export function isCutPageError(error: unknown): boolean {
	return error instanceof Error && CUT_PAGE.test(error.message);
}

/**
 * Marks the page at `address` as loaded again and answers true, or false
 * when that was done a short time ago in this tab, so a page that is cut
 * every time never loops. False too where nothing can be stored.
 */
export function claimCutReload(
	marks: () => ReloadMarks,
	address: string,
	now: number
): boolean {
	const key = `un-reload:cut:${address}`;
	try {
		const store = marks();
		const last = Number(store.getItem(key));
		if (last > 0 && now - last < CUT_AGAIN_MS) {
			return false;
		}
		store.setItem(key, String(now));
		return store.getItem(key) === String(now);
	} catch {
		return false;
	}
}

/** What the page is doing when it turns out to be cut short. */
export interface CutPage {
	address: string;
	/** An answer is still streaming or a form is being sent. */
	held: boolean;
	/** The reader is on the way to another page. */
	leaving: boolean;
	marks: () => ReloadMarks;
	now: number;
	online: boolean;
	/** A field that is still on the screen has text in it. */
	typed: boolean;
}

/**
 * What to do now: load the page again, look again in a moment, or leave it
 * to the reader and show the error screen.
 */
export function cutPageStep(page: CutPage): "reload" | "show" | "wait" {
	if (page.typed || page.held) {
		return "show";
	}
	if (page.leaving || !page.online) {
		return "wait";
	}
	return claimCutReload(page.marks, page.address, page.now) ? "reload" : "show";
}

/** Fields that hold no text of the reader. */
const NO_TEXT = new Set([
	"button",
	"checkbox",
	"color",
	"hidden",
	"image",
	"radio",
	"range",
	"reset",
	"submit",
]);

/** The part of a field that is read. */
export interface TextField {
	textContent?: string | null;
	type?: string;
	value?: string;
}

/** Whether a field has text in it, or a file. */
export function hasText(field: TextField): boolean {
	if (field.value === undefined) {
		return Boolean(field.textContent?.trim());
	}
	return !NO_TEXT.has(field.type ?? "") && field.value.trim().length > 0;
}
