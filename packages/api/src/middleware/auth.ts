import { auth } from "@updatenight/auth";
import type { TwoStepRefusal } from "@updatenight/config/two-step";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../types.ts";

export { requireRoleMiddleware, requireUserMiddleware } from "./guards.ts";

export const sessionMiddleware = createMiddleware<AppEnv>(async (c, next) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	c.set("session", session);
	c.set("user", session?.user ?? null);
	// Asked once per request: two staff guards on one route must not spend a
	// one-time pass twice. Loaded on first use, so only staff requests pay.
	let answer: Promise<TwoStepRefusal | null> | undefined;
	c.set("twoStepCheck", () => {
		answer ??= import("../lib/two-step.ts").then(({ checkStaffRequest }) =>
			checkStaffRequest(session, c.req.method, c.req.path)
		);
		return answer;
	});
	await next();
});
