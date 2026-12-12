/**
 * The admin Stats page's numbers: views of entries, posts and news over the
 * last 7, 30 or 90 days. Mounted under /api/admin by admin.ts behind its
 * admin guard; the router carries the guard itself as well.
 */
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { type StatsRange, viewStats } from "../lib/view-stats.ts";
import { requireRoleMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const adminStats = new Hono<AppEnv>();
adminStats.use("/stats", requireRoleMiddleware("admin"));

const statsQuery = z.object({
	days: z
		.enum(["7", "30", "90"])
		.default("7")
		.transform((value) => Number(value) as StatsRange),
});

adminStats.get("/stats", zValidator("query", statsQuery), async (c) => {
	const { days } = c.req.valid("query");
	c.header("Cache-Control", "private, no-store");
	return c.json(await viewStats(days));
});

export { adminStats };
