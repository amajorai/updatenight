import { Hono } from "hono";
import { publicPostHistory } from "../lib/post-history/post-history.ts";
import type { AppEnv } from "../types.ts";

// The earlier versions of a post or reply, for everyone who can open it.
// Mounted at "/" by community.ts. Moderators have their own address, with
// every version (admin-post-history.ts); this one never knows about them.
const history = new Hono<AppEnv>();

history.get("/posts/:postId/history", async (c) => {
	const found = await publicPostHistory(
		c.req.param("postId"),
		c.get("user")?.id
	);
	return found ? c.json(found) : c.json({ error: "Post not found." }, 404);
});

export { history as communityHistoryRoutes };
