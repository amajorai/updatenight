/**
 * The admin Domain rating page's numbers. Mounted at
 * /api/admin/domain-rating in front of the admin routes, so it carries the
 * admin guard itself.
 */
import { Hono } from "hono";
import { domainRatingOverview } from "../lib/domain-rating/store.ts";
import { requireRoleMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const adminDomainRating = new Hono<AppEnv>();
adminDomainRating.use("*", requireRoleMiddleware("admin"));

adminDomainRating.get("/", async (c) => {
	c.header("Cache-Control", "private, no-store");
	return c.json(await domainRatingOverview());
});

export { adminDomainRating };
