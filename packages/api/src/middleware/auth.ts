import { auth } from "@updatenight/auth";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../types.ts";

export { requireRoleMiddleware, requireUserMiddleware } from "./guards.ts";

export const sessionMiddleware = createMiddleware<AppEnv>(async (c, next) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	c.set("session", session);
	c.set("user", session?.user ?? null);
	await next();
});
