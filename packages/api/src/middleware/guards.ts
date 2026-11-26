import type { Role } from "@updatenight/types";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../types.ts";

export function requireUserMiddleware() {
	return createMiddleware<AppEnv>(async (c, next) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		await next();
	});
}

export function requireRoleMiddleware(role: Role) {
	return createMiddleware<AppEnv>(async (c, next) => {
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
