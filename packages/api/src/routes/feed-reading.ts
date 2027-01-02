import { zValidator } from "@hono/zod-validator";
import { isObjectId } from "@updatenight/db/object-id";
import {
	READING_KEEP_MS,
	READING_TABS,
	type ReadingAnswer,
} from "@updatenight/types";
import { Hono } from "hono";
import { z } from "zod";
import {
	keepReadingPlace,
	readingPlace,
	readingSince,
} from "../lib/feed-reading.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

/**
 * Where the reader stopped in a tab of the home feed (`/feed/reading`), for
 * "Continue where you left off". A visitor's place stays in the browser, so
 * only `/since` answers without an account.
 */

const tab = z.enum(READING_TABS);
const time = z.iso.datetime({ offset: true });
const mark = z.object({
	at: time,
	id: z.string().refine(isObjectId, "Invalid id."),
});

const placeInput = z.object({
	ago: z.number().int().min(0).max(READING_KEEP_MS),
	newest: mark,
	stopped: mark,
	tab,
});

const sinceQuery = z.object({
	newest: time.pipe(z.coerce.date()),
	stopped: time.pipe(z.coerce.date()),
});

const feedReading = new Hono<AppEnv>();

feedReading.get(
	"/",
	requireUserMiddleware(),
	zValidator("query", z.object({ tab })),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		c.header("Cache-Control", "private, no-store");
		const place = await readingPlace(user.id, c.req.valid("query").tab);
		return c.json({ place } satisfies ReadingAnswer);
	}
);

// The later one wins: a place read before the kept one changes nothing, and
// the answer is always what is kept now.
feedReading.put(
	"/",
	requireUserMiddleware(),
	zValidator("json", placeInput),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const place = await keepReadingPlace(user.id, c.req.valid("json"));
		return c.json({ place } satisfies ReadingAnswer);
	}
);

// How many posts are new in Recent, and the post to go back to. Following
// mixes posts, tools, news and groups, so the web app reads both from its rows.
feedReading.get("/since", zValidator("query", sinceQuery), async (c) => {
	c.header("Cache-Control", "private, no-store");
	return c.json(await readingSince(c.req.valid("query"), c.get("user")?.id));
});

export { feedReading };
