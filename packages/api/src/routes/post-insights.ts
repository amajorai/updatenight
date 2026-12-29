import { type Context, Hono } from "hono";
import { isBotAgent } from "../lib/bot-agent.ts";
import {
	findInsightsPost,
	type InsightsPost,
	loadPostActivity,
	loadPostInsights,
} from "../lib/post-insights.ts";
import { recordProfileVisit } from "../lib/post-visits.ts";
import {
	PublicWriteLimitError,
	publicWriteIdentity,
} from "../lib/public-writes.ts";
import type { AppEnv } from "../types.ts";

export interface PostInsightsDeps {
	findPost: typeof findInsightsPost;
	loadActivity: typeof loadPostActivity;
	loadInsights: typeof loadPostInsights;
	recordVisit: typeof recordProfileVisit;
}

const defaultDeps: PostInsightsDeps = {
	findPost: findInsightsPost,
	loadActivity: loadPostActivity,
	loadInsights: loadPostInsights,
	recordVisit: recordProfileVisit,
};

const MAX_PAGE = 1000;

function pageOf(value: string | undefined): number {
	const page = Number(value);
	return Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1;
}

/**
 * How a post does, for its author.
 *
 * - GET /post-insights/:id: its numbers against the author's usual post, and
 *   its views over time. The author only.
 * - GET /post-insights/:id/activity: who liked it, a page at a time. The
 *   author only; people without a public profile are counted, not named.
 * - POST /post-insights/:id/profile-visit?handle=: counts one open of the
 *   author's profile from the post. Public, like a view.
 */
export function createPostInsightsRoutes(deps: PostInsightsDeps = defaultDeps) {
	const routes = new Hono<AppEnv>();

	/** Answers with what `load` finds, to the author of the post only. */
	const forAuthor =
		(load: (post: InsightsPost, c: Context<AppEnv>) => Promise<object>) =>
		async (c: Context<AppEnv>) => {
			const user = c.get("user");
			if (!user) {
				return c.json({ error: "Unauthorized" }, 401);
			}
			const post = await deps.findPost(c.req.param("id") ?? "");
			if (!post) {
				return c.json({ error: "Not found" }, 404);
			}
			if (post.authorId !== user.id) {
				return c.json({ error: "Forbidden" }, 403);
			}
			c.header("Cache-Control", "private, no-store");
			return c.json(await load(post, c));
		};

	routes.get(
		"/post-insights/:id",
		forAuthor((post) => deps.loadInsights(post))
	);

	routes.get(
		"/post-insights/:id/activity",
		forAuthor((post, c) =>
			deps.loadActivity(post, post.authorId, pageOf(c.req.query("page")))
		)
	);

	routes.post("/post-insights/:id/profile-visit", async (c) => {
		if (isBotAgent(c.req.header("user-agent"))) {
			return c.json({ counted: false, ok: true });
		}
		const user = c.get("user");
		try {
			const counted = await deps.recordVisit({
				handle: c.req.query("handle") ?? "",
				identity: publicWriteIdentity(c.req.raw.headers, user?.id),
				postId: c.req.param("id"),
				userId: user?.id,
			});
			return c.json({ counted, ok: true });
		} catch (error) {
			if (error instanceof PublicWriteLimitError) {
				return c.json({ error: error.message }, 429);
			}
			throw error;
		}
	});

	return routes;
}

export const postInsights = createPostInsightsRoutes();
