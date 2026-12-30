// The words of what was right-clicked. The page tells what was under the
// pointer at its last right-click, which can be an earlier one: a click inside
// a frame, or one from the keyboard, does not reach the page. So the words
// count only when they belong to the address the browser gave.

import type { ContextTarget } from "./save-messages";

function sameAddress(a: string | null | undefined, b: string | null | undefined): boolean {
	if (!a || !b) return false;
	try {
		return new URL(a).href === new URL(b).href;
	} catch {
		return a === b;
	}
}

export function linkWords(target: ContextTarget | null, linkUrl: string): string {
	return sameAddress(target?.linkUrl, linkUrl) ? (target?.linkText?.trim() ?? "") : "";
}

export function imageWords(target: ContextTarget | null, srcUrl: string): string {
	return sameAddress(target?.imageUrl, srcUrl) ? (target?.imageAlt?.trim() ?? "") : "";
}
