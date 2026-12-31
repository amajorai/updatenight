import { createMiddleware } from "hono/factory";
import { z } from "zod";
import type { AppEnv } from "../types.ts";

const statusChange = z.object({ status: z.string() });

/**
 * For the edit of one news story. A story that was merged into another one
 * is kept for its links only, and leaves the admin list. A list loaded
 * before that still shows it: publishing it from there, or making it a
 * draft, would bring the repeat back next to the story it was merged into.
 */
export const keepMergedStory = createMiddleware<AppEnv>(async (c, next) => {
	let body: unknown;
	try {
		// A copy is read: the route checks the body itself.
		body = await c.req.raw.clone().json();
	} catch {
		await next();
		return;
	}
	const id = c.req.param("id");
	if (id && statusChange.safeParse(body).success) {
		const { News } = await import("@updatenight/db");
		const story = await News.findById(id)
			.select("duplicateOf")
			.lean<{ duplicateOf?: unknown } | null>();
		if (story?.duplicateOf) {
			return c.json(
				{ error: "This story was merged into another one. Reload the list." },
				409
			);
		}
	}
	await next();
});
