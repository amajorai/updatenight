import { newsletterPublicEnabled } from "@updatenight/config/newsletter";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../types.ts";

/**
 * Serves a newsletter route only while the newsletter is public
 * (NEWSLETTER_PUBLIC_ENABLED, packages/config/src/newsletter.ts). While it
 * is off the route answers 404, as a route that does not exist would, and
 * nothing behind it runs: no budget is counted and no email is asked for.
 * The unsubscribe routes never carry it.
 */
export function newsletterPublicOnly() {
	return createMiddleware<AppEnv>(async (c, next) => {
		if (!newsletterPublicEnabled(process.env)) {
			return c.json({ error: "Not found" }, 404);
		}
		await next();
	});
}
