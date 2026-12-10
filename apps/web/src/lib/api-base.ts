/**
 * The origin that signed-in API requests go to.
 *
 * In the browser it is the web app's own origin: next.config.ts forwards /api
 * and /ai to the API server, so the session cookie is set on the web host and
 * the web app's server can read it to render signed-in pages. The API runs on
 * a sibling host (api. next to app.), and the session cookie is never scoped
 * to the shared apex (packages/auth/src/cookie-domain.ts), so a cookie set by
 * the API host itself never reaches the web host.
 *
 * On the server it is the API server itself.
 */
export function apiBase(): string {
	if (typeof window !== "undefined") {
		return window.location.origin;
	}
	return process.env.NEXT_PUBLIC_SERVER_URL ?? "";
}
