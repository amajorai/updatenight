import { zValidator } from "@hono/zod-validator";
import { isObjectId } from "@updatenight/db/object-id";
import { Hono } from "hono";
import { z } from "zod";
import { forYouPage, type SignalRef } from "../lib/for-you-data.ts";
import { reportedPostIds } from "../lib/reported-posts.ts";
import { trendingPage } from "../lib/trending-feed.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

/**
 * For you (`/feed/for-you`) and the signals it learns from (`/me/signals`,
 * `/me/feedback`). See apps/web/docs/self-library-contract.md.
 */

const TARGET = z.enum(["entry", "news", "post"]);

/** What the browser may report; likes, replies and saves are read from the account. */
const BROWSER_ACTIONS = ["open", "dwell", "share"] as const;
const CARD_ACTIONS = ["more-like-this", "not-interested"] as const;

const DAY_MS = 86_400_000;
const OLDEST_DAYS = 180;

const objectId = z.string().refine(isObjectId, "Invalid id.");

/** A date in the last 180 days, or now. */
const when = z.coerce
	.date()
	.optional()
	.transform((value) => {
		const now = Date.now();
		const time = value?.getTime() ?? now;
		if (Number.isNaN(time) || time > now || time < now - OLDEST_DAYS * DAY_MS) {
			return new Date(now);
		}
		return new Date(time);
	});

const browserSignal = z.object({
	action: z.enum(BROWSER_ACTIONS),
	at: when,
	id: objectId,
	type: TARGET,
});

const forYouBody = z.object({
	exclude: z.array(z.string().max(40)).max(400).default([]),
	feedback: z
		.array(
			z.object({ action: z.enum(CARD_ACTIONS), id: objectId, type: TARGET })
		)
		.max(300)
		.default([]),
	limit: z.coerce.number().int().min(1).max(24).default(12),
	picks: z
		.array(
			z.object({
				categories: z.array(z.string().max(120)).max(20).default([]),
				id: objectId,
				kind: z.string().max(40),
				name: z.string().max(120),
			})
		)
		.max(60)
		.default([]),
	signals: z.array(browserSignal).max(300).default([]),
});

type ForYouBody = z.infer<typeof forYouBody>;

function browserRefs(body: ForYouBody): SignalRef[] {
	return [
		...body.signals,
		...body.feedback.map((item) => ({
			action: item.action,
			at: new Date(),
			id: item.id,
			type: item.type,
		})),
	];
}

/** The For you keys of the posts a person reported; they are not shown again. */
async function reportedKeys(userId: string | undefined): Promise<string[]> {
	return (await reportedPostIds(userId)).map((id) => `post:${id}`);
}

const feed = new Hono<AppEnv>();

// The browser sends what it holds (picks, card actions, what was opened and
// read); a signed-in person's account adds likes, replies, saves and views.
// A read, so a visitor can ask too.
feed.post("/for-you", zValidator("json", forYouBody), async (c) => {
	const body = c.req.valid("json");
	const user = c.get("user");
	return c.json(
		await forYouPage({
			browser: browserRefs(body),
			exclude: [...body.exclude, ...(await reportedKeys(user?.id))],
			limit: body.limit,
			picks: body.picks,
			userId: user?.id,
		})
	);
});

// The contract's read for an account, from what the account holds alone.
feed.get(
	"/for-you",
	zValidator(
		"query",
		z.object({
			limit: z.coerce.number().int().min(1).max(24).default(12),
			page: z.coerce.number().int().min(1).max(20).default(1),
		})
	),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const { limit, page } = c.req.valid("query");
		const answer = await forYouPage({
			browser: [],
			exclude: await reportedKeys(user.id),
			limit: limit * page,
			picks: [],
			userId: user.id,
		});
		return c.json({
			...answer,
			items: answer.items.slice((page - 1) * limit),
			limit,
			page,
		});
	}
);

/** Trending: the same list for everyone, ranked by what is hot right now. */
feed.get(
	"/trending",
	zValidator(
		"query",
		z.object({
			limit: z.coerce.number().int().min(1).max(30).default(20),
			page: z.coerce.number().int().min(1).max(10).default(1),
		})
	),
	async (c) => {
		const user = c.get("user");
		const { limit, page } = c.req.valid("query");
		return c.json(
			await trendingPage({
				hidden: await reportedPostIds(user?.id),
				limit,
				page,
				userId: user?.id,
			})
		);
	}
);

const me = new Hono<AppEnv>();
me.use("*", requireUserMiddleware());

/** Most signals one person may store per minute; the rest are dropped quietly. */
const SIGNALS_PER_MINUTE = 120;

me.post(
	"/signals",
	zValidator(
		"json",
		z.object({ signals: z.array(browserSignal).min(1).max(50) })
	),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const { FeedSignal } = await import("@updatenight/db");
		const recent = await FeedSignal.countDocuments({
			userId: user.id,
			createdAt: { $gte: new Date(Date.now() - 60_000) },
		});
		const room = Math.max(0, SIGNALS_PER_MINUTE - recent);
		const signals = c.req.valid("json").signals.slice(0, room);
		if (signals.length > 0) {
			await FeedSignal.insertMany(
				signals.map((signal) => ({
					action: signal.action,
					createdAt: signal.at,
					targetId: signal.id,
					targetType: signal.type,
					userId: user.id,
				}))
			);
		}
		return c.json({ stored: signals.length }, 202);
	}
);

me.post(
	"/feedback",
	zValidator(
		"json",
		z.object({
			action: z.enum(CARD_ACTIONS),
			surface: z.enum(["feed", "for-you", "directory"]).optional(),
			target: z.object({ id: objectId, type: TARGET }),
		})
	),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const { action, surface, target } = c.req.valid("json");
		const { FeedSignal } = await import("@updatenight/db");
		// One card action per person and card: a second replaces the first.
		const where = {
			targetId: target.id,
			targetType: target.type,
			userId: user.id,
		};
		await FeedSignal.deleteMany({ ...where, action: { $in: CARD_ACTIONS } });
		const saved = await FeedSignal.create({ ...where, action, surface });
		return c.json(
			{ action, createdAt: saved.createdAt, id: saved._id.toString() },
			201
		);
	}
);

me.delete("/feedback/:id", async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const id = c.req.param("id");
	if (!isObjectId(id)) {
		return c.json({ error: "Not found" }, 404);
	}
	const { FeedSignal } = await import("@updatenight/db");
	const removed = await FeedSignal.deleteOne({
		_id: id,
		action: { $in: CARD_ACTIONS },
		userId: user.id,
	});
	if (removed.deletedCount === 0) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.body(null, 204);
});

export { feed as forYouFeed, me };
