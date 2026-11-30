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

export function requireRoleMiddleware(role: Role) {
	return createMiddleware<AppEnv>(async (c, next) => {
		if (!isTrustedRequest(c.req.raw)) {
			return c.json({ error: "Untrusted origin" }, 403);
		}
		const user = c.get("user") as { role?: Role } | null;
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const roleOrder: Record<string, number> = {
			user: 0,
			editor: 1,
			admin: 2,
		};
		const userRole = user.role ?? "user";
		const userRoleOrder = roleOrder[userRole];
		if (userRoleOrder === undefined || userRoleOrder < roleOrder[role]) {
			return c.json({ error: "Forbidden" }, 403);
		}
		await next();
	});
}
