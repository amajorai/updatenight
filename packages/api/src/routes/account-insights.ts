import { zValidator } from "@hono/zod-validator";
import { visitorCountry } from "@updatenight/config/visitor-country";
import {
	DEFAULT_INSIGHT_RANGE,
	INSIGHT_POST_SORTS,
	INSIGHT_POST_TYPES,
	INSIGHT_RANGES,
	INSIGHT_SOURCES,
} from "@updatenight/types/account-insights";
import { Hono } from "hono";
import { z } from "zod";
import {
	findInsightPerson,
	loadAccountInsights,
} from "../lib/account-insights-data.ts";
import { loadInsightPosts } from "../lib/account-insights-posts.ts";
import { isBotAgent } from "../lib/bot-agent.ts";
import { recordInsightVisit } from "../lib/insight-visits.ts";
import {
	PublicWriteLimitError,
	publicWriteIdentity,
} from "../lib/public-writes.ts";
import { requireRoleMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

export interface AccountInsightsDeps {
	findPerson: typeof findInsightPerson;
	loadInsights: typeof loadAccountInsights;
	loadPosts: typeof loadInsightPosts;
	recordVisit: typeof recordInsightVisit;
}

const defaultDeps: AccountInsightsDeps = {
	findPerson: findInsightPerson,
	loadInsights: loadAccountInsights,
	loadPosts: loadInsightPosts,
	recordVisit: recordInsightVisit,
};

const PRIVATE = "private, no-store";

const overviewQuery = z.object({
	range: z.enum(INSIGHT_RANGES).catch(DEFAULT_INSIGHT_RANGE),
	tz: z.string().max(64).optional().catch(undefined),
});

const postsQuery = z.object({
	page: z.coerce.number().int().min(1).max(1000).catch(1),
	q: z.string().trim().max(80).catch(""),
	sort: z.enum(INSIGHT_POST_SORTS).catch("latest"),
	type: z.enum(INSIGHT_POST_TYPES).catch("posts"),
});

const handle = z.string().trim().min(1).max(80);
const source = z.enum(INSIGHT_SOURCES);
const visitBody = z.discriminatedUnion("kind", [
	z.object({ id: z.string().max(64), kind: z.literal("post"), source }),
	z.object({ handle, kind: z.literal("profile"), source }),
	z.object({ handle, kind: z.literal("link") }),
]);

/**
 * How an account does, for its owner.
 *
 * - GET /account-insights?range=&tz=: the numbers of the signed-in account.
 *   There is no way to ask for another one here.
 * - GET /account-insights/posts: the own posts or replies with their numbers.
 * - GET /account-insights/staff/:handle: the numbers of anyone, staff only.
 * - POST /account-insights/visit: counts a visit of a post or profile, or a
 *   click on the website of a profile. Public, like a view.
 */
export function createAccountInsightsRoutes(
	deps: AccountInsightsDeps = defaultDeps
) {
	const routes = new Hono<AppEnv>();

	routes.get(
		"/account-insights",
		zValidator("query", overviewQuery),
		async (c) => {
			const user = c.get("user");
			if (!user) {
				return c.json({ error: "Unauthorized" }, 401);
			}
			const person = await deps.findPerson({ userId: user.id });
			if (!person) {
				return c.json({ error: "Not found" }, 404);
			}
			const { range, tz } = c.req.valid("query");
			c.header("Cache-Control", PRIVATE);
			return c.json(await deps.loadInsights(person, { range, timeZone: tz }));
		}
	);

	routes.get(
		"/account-insights/posts",
		zValidator("query", postsQuery),
		async (c) => {
			const user = c.get("user");
			if (!user) {
				return c.json({ error: "Unauthorized" }, 401);
			}
			c.header("Cache-Control", PRIVATE);
			return c.json(await deps.loadPosts(user.id, c.req.valid("query")));
		}
	);

	routes.get(
		"/account-insights/staff/:handle",
		requireRoleMiddleware("admin"),
		zValidator("query", overviewQuery),
		async (c) => {
			const person = await deps.findPerson({ handle: c.req.param("handle") });
			if (!person) {
				return c.json({ error: "Not found" }, 404);
			}
			const { range, tz } = c.req.valid("query");
			c.header("Cache-Control", PRIVATE);
			return c.json(await deps.loadInsights(person, { range, timeZone: tz }));
		}
	);

	routes.post(
		"/account-insights/visit",
		zValidator("json", visitBody),
		async (c) => {
			if (isBotAgent(c.req.header("user-agent"))) {
				return c.json({ counted: false, ok: true });
			}
			const user = c.get("user");
			try {
				const counted = await deps.recordVisit(c.req.valid("json"), {
					country: visitorCountry(c.req.raw.headers),
					identity: publicWriteIdentity(c.req.raw.headers, user?.id),
					userId: user?.id,
				});
				return c.json({ counted, ok: true });
			} catch (error) {
				if (error instanceof PublicWriteLimitError) {
					return c.json({ error: error.message }, 429);
				}
				throw error;
			}
		}
	);

	return routes;
}

export const accountInsights = createAccountInsightsRoutes();
