import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import {
	olderWork,
	personSeenBy,
	WORK_CURSOR,
	type WorkList,
} from "../lib/person-work.ts";
import type { AppEnv } from "../types.ts";

// The rest of each tab of a person's page. Mounted at "/" by community.ts.
const community = new Hono<AppEnv>();

const olderQuerySchema = z.object({
	after: z.string().regex(WORK_CURSOR).optional(),
});

/**
 * The projects, posts, articles or replies of a person after the ones their
 * page came with, by the same rules as that page. The owner's posts that wait
 * for review are all on the page itself, so they are not here.
 */
community.get(
	"/people/:handle/:list{articles|posts|projects|replies}",
	zValidator("query", olderQuerySchema),
	async (c) => {
		const viewerId = c.get("user")?.id;
		const person = await personSeenBy(c.req.param("handle"), viewerId);
		if (!person) {
			return c.json({ error: "Profile not found." }, 404);
		}
		if (person.own) {
			c.header("Cache-Control", "private, no-store");
		}
		return c.json(
			await olderWork({
				after: c.req.valid("query").after,
				list: c.req.param("list") as WorkList,
				own: person.own,
				userId: person.profile.userId,
				viewerId,
			})
		);
	}
);

export { community as communityPersonRoutes };
