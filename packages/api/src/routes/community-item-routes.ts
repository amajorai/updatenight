import { zValidator } from "@hono/zod-validator";
import type { ItemReactionRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { Hono } from "hono";
import { z } from "zod";
import { askedLike, likeUpdate } from "../lib/asked-like.ts";
import { threadQuerySchema } from "../lib/community-schemas.ts";
import {
	itemRepliesFilter,
	OPEN_POST,
	repliesPage,
	threadItemOf,
} from "../lib/community-threads.ts";
import { forgetLiveCounts } from "../lib/live-counts-cache.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";

// Likes and replies on the automatic feed rows: news stories and catalog
// entries (tools, MCP servers, skills). Mounted at "/" by community.ts, so
// they sit beside the post routes under /api/community/items. A reply to a
// row is a post whose `target` names the row; it is written through
// POST /feed like any other post.
const items = new Hono<AppEnv>();

export type ItemType = "news" | "entry";

/** The most rows one count request may ask about: a few feed pages. */
export const MAX_SUMMARY_ITEMS = 60;

type Reactions = Pick<ItemReactionRecord, "likedBy">;

function itemTypeOf(value: string): ItemType | null {
	return value === "news" || value === "entry" ? value : null;
}

/** The row a request is about, or why it cannot be. */
function itemOf(
	type: string,
	id: string
): { id: string; type: ItemType } | null {
	const itemType = itemTypeOf(type);
	if (!(itemType && isObjectId(id))) {
		return null;
	}
	return { id, type: itemType };
}

/** Only published stories and entries can be liked or answered. */
async function itemExists(item: {
	id: string;
	type: ItemType;
}): Promise<boolean> {
	const { Entry, News } = await import("@updatenight/db");
	const filter = { _id: item.id, status: "published" };
	const found =
		item.type === "news"
			? await News.exists(filter)
			: await Entry.exists(filter);
	return Boolean(found);
}

const summaryQuerySchema = z.object({
	ids: z
		.string()
		.min(1)
		.max(MAX_SUMMARY_ITEMS * 32),
});

/** "news:<id>,entry:<id>" into the rows it names, wrong ones left out. */
export function parseItemKeys(
	value: string
): { id: string; key: string; type: ItemType }[] {
	const seen = new Set<string>();
	const out: { id: string; key: string; type: ItemType }[] = [];
	for (const key of value.split(",")) {
		const [type = "", id = ""] = key.trim().split(":");
		const item = itemOf(type, id);
		const clean = item ? `${item.type}:${item.id}` : "";
		if (item && !seen.has(clean)) {
			seen.add(clean);
			out.push({ ...item, key: clean });
		}
	}
	return out.slice(0, MAX_SUMMARY_ITEMS);
}

/**
 * All the replies under each row, at any depth, counted in one query. A
 * direct reply counts itself and every reply under it that shows, so what
 * hangs from a hidden one is not counted. A deleted reply counts only what
 * is under it.
 */
export async function replyCounts(
	keys: { id: string; type: ItemType }[]
): Promise<Map<string, number>> {
	const { CommunityPost } = await import("@updatenight/db");
	const rows = await CommunityPost.aggregate<{
		_id: { itemId: string; itemType: ItemType };
		count: number;
	}>([
		{
			$match: {
				$or: keys.map(({ id, type }) => ({
					"target.itemType": type,
					"target.itemId": id,
				})),
				type: "reply",
				...OPEN_POST,
				replyToId: null,
			},
		},
		{
			$group: {
				_id: { itemId: "$target.itemId", itemType: "$target.itemType" },
				count: {
					$sum: {
						$add: [
							{ $cond: ["$deletedAt", 0, 1] },
							{ $ifNull: ["$replyCount", 0] },
						],
					},
				},
			},
		},
	]);
	return new Map(
		rows.map((row) => [`${row._id.itemType}:${row._id.itemId}`, row.count])
	);
}

// The like and reply counts of the rows on screen, in one request, with
// whether the viewer liked each. A row nobody reacted to is left out.
items.get(
	"/items/reactions",
	zValidator("query", summaryQuerySchema),
	async (c) => {
		const keys = parseItemKeys(c.req.valid("query").ids);
		if (keys.length === 0) {
			return c.json({ items: {} });
		}
		const { ItemReaction } = await import("@updatenight/db");
		const [found, replies] = await Promise.all([
			ItemReaction.find({
				$or: keys.map(({ id, type }) => ({ itemId: id, itemType: type })),
			})
				.select("itemType itemId likedBy")
				.lean<(Reactions & { itemId: string; itemType: ItemType })[]>(),
			replyCounts(keys),
		]);
		const viewerId = c.get("user")?.id;
		const out: Record<
			string,
			{ likeCount: number; liked: boolean; replyCount: number }
		> = {};
		for (const row of found) {
			const key = `${row.itemType}:${row.itemId}`;
			out[key] = {
				likeCount: row.likedBy.length,
				liked: viewerId ? row.likedBy.includes(viewerId) : false,
				replyCount: replies.get(key) ?? 0,
			};
		}
		for (const [key, replyCount] of replies) {
			if (replyCount > 0) {
				out[key] ??= { likeCount: 0, liked: false, replyCount };
			}
		}
		return c.json({ items: out });
	}
);

items.post("/items/:type/:id/like", requireUserMiddleware(), async (c) => {
	const user = c.get("user");
	if (!user) {
		return c.json({ error: "Unauthorized" }, 401);
	}
	const item = itemOf(c.req.param("type"), c.req.param("id"));
	if (!item) {
		return c.json({ error: "Invalid item." }, 400);
	}
	if (!(await itemExists(item))) {
		return c.json({ error: "Not found." }, 404);
	}
	if (await overWriteBudget("like", user.id)) {
		return c.json(TOO_MANY_WRITES, 429);
	}

	const { ItemReaction } = await import("@updatenight/db");
	const key = { itemId: item.id, itemType: item.type };
	const current = await ItemReaction.findOne(key)
		.select("likedBy")
		.lean<Pick<Reactions, "likedBy"> | null>();
	const wasLiked = current?.likedBy.includes(user.id) ?? false;
	const liked = (await askedLike(c)) ?? !wasLiked;
	const updated = await ItemReaction.findOneAndUpdate(
		key,
		likeUpdate(liked, user.id),
		{ new: true, upsert: liked }
	)
		.select("likedBy")
		.lean<Pick<Reactions, "likedBy"> | null>();
	forgetLiveCounts(`${item.type}:${item.id}`);
	return c.json({
		liked,
		likeCount: updated?.likedBy.length ?? 0,
	});
});

// The replies under a row, Top or newest first, each with its first answers,
// the row itself as the head of the thread, and the count of every reply
// under it.
items.get(
	"/items/:type/:id/replies",
	zValidator("query", threadQuerySchema),
	async (c) => {
		const item = itemOf(c.req.param("type"), c.req.param("id"));
		if (!item) {
			return c.json({ error: "Invalid item." }, 400);
		}
		const head = await threadItemOf(item.type, item.id);
		if (!head) {
			return c.json({ error: "Not found." }, 404);
		}
		const viewerId = c.get("user")?.id;
		const [replies, counts] = await Promise.all([
			repliesPage(
				itemRepliesFilter(item.type, item.id),
				c.req.valid("query"),
				viewerId
			),
			replyCounts([item]),
		]);
		const replyCount = counts.get(`${item.type}:${item.id}`) ?? 0;
		return c.json({ item: head, replies, replyCount });
	}
);

export { items as communityItemRoutes };
