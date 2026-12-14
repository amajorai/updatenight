import { resolveHosts } from "./hosts";

// Read once from the build's environment (see lib/hosts.ts). Vite replaces
// these two names at build time, so they must stay spelled out in full.
const hosts = resolveHosts({
	WXT_WEB_URL: import.meta.env.WXT_WEB_URL,
	WXT_API_URL: import.meta.env.WXT_API_URL,
});

/** The web app: sign-in, entry pages, search and the library. */
export const WEB_BASE = hosts.webUrl;

/** The API every request goes to. */
export const API_BASE = hosts.apiUrl;

/** Pages on Update Night itself never get the "On Update Night" card. */
export function isOwnSite(url: string): boolean {
	try {
		const origin = new URL(url).origin;
		return origin === WEB_BASE || origin === API_BASE;
	} catch {
		return false;
	}
}
