import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { postEditInputSchema } from "../lib/community-schemas.ts";
import { staffPostHistory } from "../lib/post-history/post-history.ts";
import {
	moderatePost,
	setVersionRemoved,
} from "../lib/post-history/post-moderation.ts";
import { POST_BUSY } from "../lib/post-history/post-revisions.ts";
import { rootsWithReactions } from "../lib/reaction-summary.ts";
import type { AppEnv } from "../types.ts";
import { publicPost } from "./community-public-shapes.ts";

/**
 * Moderators and the history of a post or reply: every version, a change of
 * the words, and taking one version out of the public history. Mounted under
 * the admin router, which checks the admin role.
 */
const adminPostHistory = new Hono<AppEnv>();

const wordsSchema = postEditInputSchema.pick({ body: true, tags: true });
const versionSchema = z.object({
	id: z.string(),
	version: z.coerce.number().int().min(0),
});

adminPostHistory.get("/posts/:id/history", async (c) => {
	const found = await staffPostHistory(c.req.param("id"));
	return found
		? c.json(found)
		: c.json({ error: "There are no versions of this post." }, 404);
});

adminPostHistory.patch(
	"/posts/:id",
	zValidator("json", wordsSchema),
	async (c) => {
		const user = c.get("user") as { id: string };
		const result = await moderatePost(
			user.id,
			c.req.param("id"),
			c.req.valid("json")
		);
		if (result.state === "saved") {
			const roots = await rootsWithReactions([result.post]);
			return c.json({ post: publicPost(result.post, user.id, roots) });
		}
		return result.state === "busy"
			? c.json({ error: POST_BUSY }, 409)
			: c.json({ error: "Post not found." }, 404);
	}
);

adminPostHistory.patch(
	"/posts/:id/history/:version",
	zValidator("param", versionSchema),
	zValidator("json", z.object({ removed: z.boolean() })),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { id, version } = c.req.valid("param");
		const { removed } = c.req.valid("json");
		return (await setVersionRemoved(user.id, { postId: id, version }, removed))
			? c.json({ ok: true, removed })
			: c.json({ error: "There is no such earlier version." }, 404);
	}
);

export { adminPostHistory };
