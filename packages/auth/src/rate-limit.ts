import type { BetterAuthOptions } from "better-auth";

/**
 * How Better Auth tells visitors apart for its rate limit.
 *
 * A browser's request reaches the API through Cloudflare, the proxy and the
 * web app's rewrite, so X-Forwarded-For holds several hops. Better Auth reads
 * only a single-value X-Forwarded-For, so it found no address and counted
 * every visitor in one shared bucket per path: a few pages loading at once
 * got 429 on the session read. Cloudflare sets CF-Connecting-IP to the
 * visitor's address on every request it passes on, so that header comes
 * first (the same order as apps/server/src/rate-limit.ts).
 */
export const clientIpOptions = {
	ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"],
} satisfies NonNullable<BetterAuthOptions["advanced"]>["ipAddress"];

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
