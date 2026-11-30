/**
 * Who may show this site in a frame. Every page may be framed by this site
 * only, against clickjacking; the embed cards under /embed/ are the one
 * exception and send their own policy (frame-ancestors *) from the route.
 */
export const EMBED_PATH_PREFIX = "/embed/";

export const FRAME_PROTECTION_HEADERS = {
	"Content-Security-Policy": "frame-ancestors 'self'",
	"X-Frame-Options": "SAMEORIGIN",
} as const;

/** True only for the embed card routes. The path is the parsed, normalised one. */
export function isEmbedPath(pathname: string): boolean {
	return pathname.startsWith(EMBED_PATH_PREFIX);
}

/** The frame headers the proxy sets on a response: none for embeds, the protection elsewhere. */
export function frameHeadersFor(pathname: string): Record<string, string> {
	return isEmbedPath(pathname) ? {} : { ...FRAME_PROTECTION_HEADERS };
}
