// The two addresses the extension talks to: the web app (sign-in, entry
// pages, the library) and the API. They are set at build time from
// WXT_WEB_URL and WXT_API_URL; without them the build uses production.
// wxt.config.ts reads the same values for the manifest's host permission, so
// the code and the permission can never name different hosts.

export const DEFAULT_WEB_URL = "https://updatenight.com";
export const DEFAULT_API_URL = "https://api.updatenight.com";

export interface HostSettings {
	readonly WXT_WEB_URL?: string;
	readonly WXT_API_URL?: string;
}

export interface Hosts {
	webUrl: string;
	apiUrl: string;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** The origin of a configured address. Plain http is only allowed for this computer. */
export function originOf(value: string | undefined, fallback: string, name: string): string {
	const raw = value?.trim();
	if (!raw) {
		return fallback;
	}
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		throw new Error(`${name} is not a web address: ${raw}`);
	}
	const local = LOCAL_HOSTS.has(url.hostname);
	if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
		throw new Error(`${name} must use https (plain http only for localhost): ${raw}`);
	}
	return url.origin;
}

export function resolveHosts(settings: HostSettings): Hosts {
	return {
		webUrl: originOf(settings.WXT_WEB_URL, DEFAULT_WEB_URL, "WXT_WEB_URL"),
		apiUrl: originOf(settings.WXT_API_URL, DEFAULT_API_URL, "WXT_API_URL"),
	};
}

/**
 * The manifest match pattern for an origin. Match patterns carry no port, so
 * a local test server on any port is covered by its host.
 */
export function hostPermission(origin: string): string {
	const url = new URL(origin);
	return `${url.protocol}//${url.hostname}/*`;
}
