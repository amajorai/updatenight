import { auth } from "@updatenight/auth";
import { trustedMutation } from "@updatenight/config/security";
import type { Role } from "@updatenight/types";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../types.ts";

export const sessionMiddleware = createMiddleware<AppEnv>(async (c, next) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	c.set("session", session);
	c.set("user", session?.user ?? null);
	await next();
});

export function requireUserMiddleware() {
	return createMiddleware<AppEnv>(async (c, next) => {
		if (
			!(
				["GET", "HEAD", "OPTIONS"].includes(c.req.method) ||
				trustedMutation(c.req.raw.headers, c.req.url, [
					process.env.CORS_ORIGIN ?? "",
				])
			)
		) {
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
		if (
			!(
				["GET", "HEAD", "OPTIONS"].includes(c.req.method) ||
				trustedMutation(c.req.raw.headers, c.req.url, [
					process.env.CORS_ORIGIN ?? "",
				])
			)
		) {
			return c.json({ error: "Untrusted origin" }, 403);
		}
		const user = c.get("user") as { role?: Role } | null;
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const roleOrder: Record<Role, number> = { user: 0, editor: 1, admin: 2 };
		const userRole = user.role ?? "user";
		if (roleOrder[userRole] < roleOrder[role]) {
			return c.json({ error: "Forbidden" }, 403);
		}
		await next();
	});
}
