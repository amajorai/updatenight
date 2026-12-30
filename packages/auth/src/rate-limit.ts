import { signedVisitorAddress } from "@updatenight/config/visitor-address";
import type { BetterAuthOptions } from "better-auth";

/**
 * The address the web server signed for its visitor, checked. Only
 * withVisitorAddress writes this header: what a caller sends under this name
 * never reaches Better Auth.
 */
const CHECKED_ADDRESS_HEADER = "x-checked-visitor-address";

/**
 * How Better Auth tells visitors apart for its rate limit.
 *
 * A browser's request reaches the API through Cloudflare, the proxy and the
 * web app's rewrite, so X-Forwarded-For holds several hops. Better Auth reads
 * only a single-value X-Forwarded-For, so it found no address and counted
 * every visitor in one shared bucket per path: a few pages loading at once
 * got 429 on the session read. Cloudflare sets CF-Connecting-IP to the
 * visitor's address on every request it passes on, so that header comes
 * before it (the same order as apps/server/src/rate-limit.ts).
 *
 * On a request the web app passes on, Cloudflare names the web app's server,
 * so all visitors of the site would share its limits. The address the web
 * app signed comes first (withVisitorAddress).
 */
export const clientIpOptions = {
	ipAddressHeaders: [
		CHECKED_ADDRESS_HEADER,
		"cf-connecting-ip",
		"x-forwarded-for",
	],
} satisfies NonNullable<BetterAuthOptions["advanced"]>["ipAddress"];

/**
 * The request as Better Auth gets it: with the visitor's address when the web
 * app signed it (@updatenight/config/visitor-address), and without a header
 * of that name from outside. A request with neither goes on as it is.
 */
export function withVisitorAddress(request: Request): Request {
	const visitor = signedVisitorAddress(request.headers);
	if (!(visitor || request.headers.has(CHECKED_ADDRESS_HEADER))) {
		return request;
	}
	const headers = new Headers(request.headers);
	headers.delete(CHECKED_ADDRESS_HEADER);
	if (visitor) {
		headers.set(CHECKED_ADDRESS_HEADER, visitor);
	}
	return new Request(request, { headers });
}

/**
 * The session read is not limited. Every page asks for it, once from the
 * browser and once from the web app's server, which calls with its own
 * address, so a limit there would sign out visitors who share the web
 * server's bucket. It only reads the caller's own cookie.
 *
 * A verification email goes to an address the caller names, so a visitor
 * gets three in ten minutes; Better Auth's own rule allows three a minute.
 */
export const rateLimitOptions = {
	customRules: {
		"/get-session": false,
		"/send-verification-email": { max: 3, window: 600 },
	},
} satisfies BetterAuthOptions["rateLimit"];
