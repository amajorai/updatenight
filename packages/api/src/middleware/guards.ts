import { trustedApiMutation } from "@updatenight/config/security";
import type { Role } from "@updatenight/types";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../types.ts";

const SAFE_METHODS = ["GET", "HEAD", "OPTIONS"];

// Cookie-authenticated mutations must come from the API origin, the
// configured web origin or a configured extension origin, even when an
// Authorization header is also present. The allow list lives in one place,
// `trustedApiMutation` in the config package.
function isTrustedRequest(request: Request): boolean {
	return (
		SAFE_METHODS.includes(request.method) ||
		trustedApiMutation(request.headers, request.url, process.env)
	);
}

export function requireUserMiddleware() {
	return createMiddleware<AppEnv>(async (c, next) => {
		if (!isTrustedRequest(c.req.raw)) {
			return c.json({ error: "Untrusted origin" }, 403);
		}
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		await next();
	});
}

// The rank of every role this code knows. It is a Map and not an object, so
// a stored role that is named like an object member ("constructor",
// "__proto__", "toString") has no rank either, as in requireRole of the auth
// package.
const ROLE_RANK: ReadonlyMap<unknown, number> = new Map<unknown, number>([
	["user", 0],
	["editor", 1],
	["admin", 2],
]);

export function requireRoleMiddleware(role: Role) {
	return createMiddleware<AppEnv>(async (c, next) => {
		if (!isTrustedRequest(c.req.raw)) {
			return c.json({ error: "Untrusted origin" }, 403);
		}
		const user = c.get("user") as { role?: unknown } | null;
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		// An account without a stored role counts as a user. A stored role this
		// code does not know has no rank and is refused, whatever role is asked
		// for; so is every account when the role asked for has no rank.
		const held = ROLE_RANK.get(user.role ?? "user");
		const needed = ROLE_RANK.get(role);
		if (held === undefined || needed === undefined || held < needed) {
			return c.json({ error: "Forbidden" }, 403);
		}
		if (needed > 0) {
			// Staff routes also need the second step of the account. Without the
			// check on the request nobody gets in.
			const check = c.get("twoStepCheck");
			const refusal = check ? await check() : { error: "Forbidden" };
			if (refusal) {
				return c.json(refusal, 403);
			}
		}
		await next();
	});
}
