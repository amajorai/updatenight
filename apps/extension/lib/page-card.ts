// Shared by the content script and the background for the "On Update Night"
// card: the message names, the entry shape, and which pages are checked.

import { isCardDismissed } from "./settings";

export const PAGE_CARD_LOOKUP = "UN_PAGE_LOOKUP";
export const PAGE_CARD_SAVE = "UN_PAGE_SAVE";

/** A directory entry as POST /api/entries/lookup answers it. */
export interface PageCardEntry {
	_id: string;
	kind: string;
	slug: string;
	name: string;
	tagline?: string | null;
	homepageUrl?: string | null;
	ogImage?: string | null;
}

export interface PageLookupAnswer {
	entry: PageCardEntry | null;
	dismissed?: boolean;
}

const PRIVATE_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home.arpa", ".corp", ".intranet"];

function isPrivateIp(host: string): boolean {
	if (host.startsWith("[")) return true; // IPv6 literals: never a listed site
	const parts = host.split(".").map(Number);
	if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return false;
	const [a, b] = parts as [number, number, number, number];
	return (
		a === 10 ||
		a === 127 ||
		a === 0 ||
		(a === 169 && b === 254) ||
		(a === 172 && b >= 16 && b <= 31) ||
		(a === 192 && b === 168) ||
		(a === 100 && b >= 64 && b <= 127)
	);
}

/**
 * Pages worth asking about: public web pages only. Local and intranet
 * addresses never leave the browser.
 */
export function isPublicPage(value: string): boolean {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return false;
	}
	if (url.protocol !== "https:" && url.protocol !== "http:") return false;
	if (url.username || url.password) return false;
	const host = url.hostname.toLowerCase();
	if (!host.includes(".") && !host.startsWith("[")) return false;
	if (host === "localhost" || PRIVATE_SUFFIXES.some((s) => host.endsWith(s))) return false;
	if (isPrivateIp(host)) return false;
	return true;
}

export const isDismissed = isCardDismissed;
