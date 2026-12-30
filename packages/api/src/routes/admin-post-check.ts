import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { settleUnread, unreadPosts } from "../lib/post-check/unread.ts";
import type { AppEnv } from "../types.ts";

/**
 * The posts the automatic check could not read, and what an admin decides
 * about one. Mounted under the admin router, which checks the admin role.
 */
const adminPostCheck = new Hono<AppEnv>();

adminPostCheck.get("/post-check/unread", async (c) =>
	c.json(await unreadPosts())
);

adminPostCheck.post(
	"/post-check/:id",
	zValidator("json", z.object({ action: z.enum(["hide", "keep"]) })),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { action } = c.req.valid("json");
		const id = c.req.param("id");
		if (!(await settleUnread(id, action))) {
			return c.json({ error: "Somebody looked at this post already." }, 404);
		}
		const { AuditLog } = await import("@updatenight/db");
		await AuditLog.create({
			action: `post-check.${action}`,
			actorId: user.id,
			targetId: `post:${id}`,
		});
		return c.json({ ok: true });
	}
);

export { adminPostCheck };
