import { zValidator } from "@hono/zod-validator";
import { POST_DRAFT_MAX_COUNT } from "@updatenight/types";
import { Hono } from "hono";
import {
	deletePostDraft,
	listPostDrafts,
	savePostDraft,
} from "../lib/community-drafts.ts";
import {
	postDraftInputSchema,
	postDraftKeySchema,
} from "../lib/community-schemas.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";

// The drafts of the signed-in member's own posts. Mounted at "/" by
// community.ts. A draft needs no public profile: only a post does.
const drafts = new Hono<AppEnv>();

drafts.get("/drafts", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	c.header("Cache-Control", "private, no-store");
	return c.json({ drafts: await listPostDrafts(user.id) });
});

// Saves a draft under the key the browser made. Safe to send twice.
drafts.put(
	"/drafts/:key",
	requireUserMiddleware(),
	zValidator("param", postDraftKeySchema),
	zValidator("json", postDraftInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		if (await overWriteBudget("draft", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		const draft = await savePostDraft(
			user.id,
			c.req.valid("param").key,
			c.req.valid("json")
		);
		if (!draft) {
			return c.json(
				{
					error: `You have ${POST_DRAFT_MAX_COUNT} drafts. Delete one to save another.`,
				},
				409
			);
		}
		return c.json({ draft });
	}
);

drafts.delete(
	"/drafts/:key",
	requireUserMiddleware(),
	zValidator("param", postDraftKeySchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		await deletePostDraft(user.id, c.req.valid("param").key);
		return c.json({ ok: true });
	}
);

export { drafts as communityDraftRoutes };
