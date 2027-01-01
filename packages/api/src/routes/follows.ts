import {
	FOLLOW_STATS_RANGES,
	FOLLOW_TARGET_KINDS,
	type FollowState,
	type FollowStatsRange,
	type FollowTargetKind,
	isFollowTopicKind,
} from "@updatenight/types";
import { type Context, Hono } from "hono";
import { alertNewFollower, fireAlert } from "../lib/alerts/events.ts";
import {
	dailyTopics,
	isTopicKey,
	setTopicDaily,
	topicDaily,
} from "../lib/follow-topics.ts";
import {
	countFollowers,
	countFollowing,
	type FollowTarget,
	findFollowTarget,
	findOwnPerson,
	followTarget,
	isFollowing,
	listFollowers,
	listFollowing,
	loadFollowStats,
	unfollowTarget,
} from "../lib/follows.ts";
import { findStatsPost, loadPostStats } from "../lib/post-stats.ts";
import { recordFollowFromPost } from "../lib/post-visits.ts";
import { shareSlugSchema } from "../lib/share-events.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";
import { postInsights } from "./post-insights.ts";

export interface FollowRouteDeps {
	/** Tells a person about a new follower; off unless alerts are set up. */
	alertFollower?: typeof alertNewFollower;
	countFollowers: typeof countFollowers;
	countFollowing: typeof countFollowing;
	/** The topics a person gets daily summaries of. */
	dailyTopics?: typeof dailyTopics;
	findPost: typeof findStatsPost;
	findTarget: typeof findFollowTarget;
	follow: typeof followTarget;
	/** Counts a new follow for the post that led to it. */
	followFromPost?: typeof recordFollowFromPost;
	isFollowing: typeof isFollowing;
	isOrgMember: (userId: string, orgId: string) => Promise<boolean>;
	listFollowers: typeof listFollowers;
	listFollowing: typeof listFollowing;
	loadPostStats: typeof loadPostStats;
	loadStats: typeof loadFollowStats;
	overBudget: (userId: string) => Promise<boolean>;
	/** The user's own profile, public or not; null when they have none. */
	selfPerson: typeof findOwnPerson;
	setTopicDaily?: typeof setTopicDaily;
	/** Whether a follower gets a daily summary of a topic. */
	topicDaily?: typeof topicDaily;
	unfollow: typeof unfollowTarget;
}

const defaultDeps: FollowRouteDeps = {
	alertFollower: alertNewFollower,
	countFollowers,
	countFollowing,
	dailyTopics,
	findPost: findStatsPost,
	findTarget: findFollowTarget,
	follow: followTarget,
	followFromPost: recordFollowFromPost,
	isFollowing,
	isOrgMember: async (userId, orgId) => {
		const { assertOrgMember } = await import("./organizations.ts");
		return (await assertOrgMember(userId, orgId)) !== null;
	},
	listFollowers,
	listFollowing,
	loadPostStats,
	loadStats: loadFollowStats,
	overBudget: (userId) => overWriteBudget("follow", userId),
	selfPerson: findOwnPerson,
	setTopicDaily,
	topicDaily,
	unfollow: unfollowTarget,
};

const isKind = (value: string): value is FollowTargetKind =>
	(FOLLOW_TARGET_KINDS as readonly string[]).includes(value);

/** The range of a stats request: 30 days unless 7 or 90 is asked for. */
export function statsRange(value: string | undefined): FollowStatsRange {
	const asked = Number(value);
	return (FOLLOW_STATS_RANGES as readonly number[]).includes(asked)
		? (asked as FollowStatsRange)
		: 30;
}

/** The page of a list request, 1 when missing or not a page number. */
export function listPage(value: string | undefined): number {
	const asked = Number(value);
	return Number.isInteger(asked) && asked >= 1 && asked <= 1000 ? asked : 1;
}

/**
 * Follows of people, publishers and topics (tags and categories).
 *
 * - GET /follows/:kind/:key: follower and following counts, and whether the
 *   viewer follows it or owns it. Public.
 * - PUT and DELETE /follows/:kind/:key: follow and stop following. Signed
 *   in, never your own profile or your team's publisher, on a write budget.
 *   `?via=` on a PUT names the post that led to the follow.
 * - GET /follows/:kind/:key/followers and /follows/person/:key/following:
 *   the lists, a page at a time. Public. A topic has only a count.
 * - PUT and DELETE /follows/:kind/:key/daily: the daily summary of a topic
 *   the viewer follows. Off until it is turned on.
 * - GET /follow-stats/person and /follow-stats/publisher/:slug: followers
 *   and page views per day, for the profile's owner and the publisher's team.
 * - GET /follow-stats/post/:id: the views per day of one post, for its
 *   author only.
 */
export function createFollowRoutes(deps: FollowRouteDeps = defaultDeps) {
	const routes = new Hono<AppEnv>();

	async function owns(target: FollowTarget, userId: string) {
		if (target.ownerUserId) {
			return target.ownerUserId === userId;
		}
		return target.orgId ? await deps.isOrgMember(userId, target.orgId) : false;
	}

	async function resolve(kind: string, key: string) {
		if (!isKind(kind)) {
			return null;
		}
		const known = isFollowTopicKind(kind)
			? isTopicKey(key)
			: shareSlugSchema.safeParse(key).success;
		if (!known) {
			return null;
		}
		return await deps.findTarget(kind, key);
	}

	async function state(
		target: FollowTarget,
		userId: string | null
	): Promise<FollowState> {
		const [followers, following, followed, own] = await Promise.all([
			deps.countFollowers(target),
			target.kind === "person" ? deps.countFollowing(target) : null,
			userId ? deps.isFollowing(target, userId) : false,
			userId ? owns(target, userId) : false,
		]);
		const daily =
			followed && userId && isFollowTopicKind(target.kind)
				? await deps.topicDaily?.(target, userId)
				: undefined;
		return {
			...(daily === undefined ? {} : { daily }),
			followed,
			followers,
			following,
			own,
		};
	}

	routes.get("/follow-stats/person", async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const target = await deps.selfPerson(user.id);
		if (!target) {
			return c.json({ error: "Not found" }, 404);
		}
		c.header("Cache-Control", "private, no-store");
		return c.json(
			await deps.loadStats(target, statsRange(c.req.query("days")))
		);
	});

	routes.get("/follow-stats/publisher/:slug", async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const target = await resolve("publisher", c.req.param("slug"));
		if (!target) {
			return c.json({ error: "Not found" }, 404);
		}
		if (!(await owns(target, user.id))) {
			return c.json({ error: "Forbidden" }, 403);
		}
		c.header("Cache-Control", "private, no-store");
		return c.json(
			await deps.loadStats(target, statsRange(c.req.query("days")))
		);
	});

	routes.get("/follow-stats/post/:id", async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const post = await deps.findPost(c.req.param("id"));
		if (!post) {
			return c.json({ error: "Not found" }, 404);
		}
		if (post.authorId !== user.id) {
			return c.json({ error: "Forbidden" }, 403);
		}
		c.header("Cache-Control", "private, no-store");
		return c.json(
			await deps.loadPostStats(post, statsRange(c.req.query("days")))
		);
	});

	routes.get("/follows/:kind/:key/followers", async (c) => {
		const target = await resolve(c.req.param("kind"), c.req.param("key"));
		if (!target || isFollowTopicKind(target.kind)) {
			return c.json({ error: "Not found" }, 404);
		}
		return c.json(
			await deps.listFollowers(target, listPage(c.req.query("page")))
		);
	});

	routes.get("/follows/person/:key/following", async (c) => {
		const target = await resolve("person", c.req.param("key"));
		if (!target) {
			return c.json({ error: "Not found" }, 404);
		}
		const list = await deps.listFollowing(
			target,
			listPage(c.req.query("page"))
		);
		const user = c.get("user");
		if (!(list.topics && user && user.id === target.ownerUserId)) {
			return c.json(list);
		}
		// The summaries are the reader's own business: only on their own list.
		const daily = await deps.dailyTopics?.(user.id);
		c.header("Cache-Control", "private, no-store");
		return c.json({
			...list,
			topics: list.topics.map((topic) => ({
				...topic,
				...(daily ? { daily: daily.has(`${topic.kind}:${topic.key}`) } : {}),
			})),
		});
	});

	routes.get("/follows/:kind/:key", async (c) => {
		const target = await resolve(c.req.param("kind"), c.req.param("key"));
		if (!target) {
			return c.json({ error: "Not found" }, 404);
		}
		const user = c.get("user");
		c.header("Cache-Control", "private, no-store");
		return c.json(await state(target, user?.id ?? null));
	});

	/** Counts a new follow for the post that led to it. */
	async function creditPost(
		{ ownerUserId }: FollowTarget,
		followerId: string,
		postId: string
	): Promise<void> {
		if (!(ownerUserId && deps.followFromPost)) {
			return;
		}
		try {
			await deps.followFromPost({ authorId: ownerUserId, followerId, postId });
		} catch {
			// The follow stands whether or not the post gets the credit.
		}
	}

	/** Tells the person who is followed, and credits the post in `via`. */
	async function afterNewFollow(
		target: FollowTarget,
		followerId: string,
		via: string | undefined
	): Promise<void> {
		if (target.ownerUserId && deps.alertFollower) {
			fireAlert(
				deps.alertFollower({
					followerId,
					ownHandle: target.key,
					ownerUserId: target.ownerUserId,
				})
			);
		}
		if (via) {
			await creditPost(target, followerId, via);
		}
	}

	const change = (follow: boolean) => async (c: Context<AppEnv>) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const { kind = "", key = "" } = c.req.param() as Record<string, string>;
		const target = await resolve(kind, key);
		if (!target) {
			return c.json({ error: "Not found" }, 404);
		}
		if (await owns(target, user.id)) {
			return c.json({ error: "You can not follow your own page." }, 400);
		}
		if (await deps.overBudget(user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		const changed = await (follow ? deps.follow : deps.unfollow)(
			target,
			user.id
		);
		if (follow && changed) {
			await afterNewFollow(target, user.id, c.req.query("via"));
		}
		return c.json(await state(target, user.id));
	};
	routes.put("/follows/:kind/:key", requireUserMiddleware(), change(true));
	routes.delete("/follows/:kind/:key", requireUserMiddleware(), change(false));

	const changeDaily = (on: boolean) => async (c: Context<AppEnv>) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const { kind = "", key = "" } = c.req.param() as Record<string, string>;
		const target = isFollowTopicKind(kind) ? await resolve(kind, key) : null;
		if (!target) {
			return c.json({ error: "Not found" }, 404);
		}
		if (await deps.overBudget(user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}
		if (!(await deps.setTopicDaily?.(target, user.id, on))) {
			return c.json({ error: "Follow this topic first." }, 409);
		}
		return c.json(await state(target, user.id));
	};
	routes.put(
		"/follows/:kind/:key/daily",
		requireUserMiddleware(),
		changeDaily(true)
	);
	routes.delete(
		"/follows/:kind/:key/daily",
		requireUserMiddleware(),
		changeDaily(false)
	);

	return routes;
}

// A post's insights hang on here: follows and post stats are one area.
export const follows = createFollowRoutes().route("/", postInsights);
