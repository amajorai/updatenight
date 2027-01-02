import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import {
	liveCountsOf,
	MAX_COUNT_KEYS,
	parseCountKeys,
} from "../lib/live-counts.ts";
import type { AppEnv } from "../types.ts";

const counts = new Hono<AppEnv>();

/** The longest "entry:<id>," is 31 letters. */
const querySchema = z.object({
	ids: z
		.string()
		.min(1)
		.max(MAX_COUNT_KEYS * 32),
});

// The like and reply counts of the posts, stories and entries on screen, and
// the reactions of the posts, in one request:
// ?ids=post:<id>,news:<id>,entry:<id>. Open pages poll it, so it carries
// numbers and nothing else. The browser keeps no copy; the server reuses its
// own for a few seconds.
counts.get("/live-counts", zValidator("query", querySchema), async (c) => {
	c.header("Cache-Control", "no-store");
	return c.json({
		items: await liveCountsOf(parseCountKeys(c.req.valid("query").ids)),
	});
});

export { counts as communityLiveCountRoutes };
