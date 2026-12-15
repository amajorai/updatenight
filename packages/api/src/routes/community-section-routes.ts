import { Hono } from "hono";
import { communityCounts } from "../lib/community-counts.ts";
import { listedJobCount } from "../lib/jobs-store.ts";
import type { AppEnv } from "../types.ts";

// How many real entries each community section has. The web opens a section
// to search and shows it in the nav only with enough of them. Mounted at "/"
// by community.ts.
const community = new Hono<AppEnv>();

community.get("/sections", async (c) => {
	const [sections, jobs] = await Promise.all([
		communityCounts(),
		listedJobCount().catch(() => 0),
	]);
	const counts = { ...sections, jobs };
	c.header("Cache-Control", "public, max-age=300");
	return c.json({ counts });
});

export { community as communitySectionRoutes };
