import { zValidator } from "@hono/zod-validator";
import type { ItemReactionRecord } from "@updatenight/db";
import { isObjectId } from "@updatenight/db/object-id";
import { Hono } from "hono";
import { z } from "zod";
import {
	commentInputSchema,
	MAX_COMMENTS_PER_POST,
} from "../lib/community-schemas.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { publicComment } from "./community-public-shapes.ts";
import { publicProfileOf } from "./community-visibility.ts";
import { overWriteBudget, TOO_MANY_WRITES } from "./community-write-budget.ts";

// Likes and replies on the automatic feed rows: news stories and catalog
// entries (tools, MCP servers, skills). Mounted at "/" by community.ts, so
// they sit beside the post routes under /api/community/items.
const items = new Hono<AppEnv>();

export type ItemType = "news" | "entry";

/** The most rows one count request may ask about: a few feed pages. */
export const MAX_SUMMARY_ITEMS = 60;

/** An automatic row has no author, so nobody counts as its author. */
const NO_AUTHOR = "";

type Reactions = Pick<ItemReactionRecord, "comments" | "likedBy">;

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
		const found = await ItemReaction.find({
			$or: keys.map(({ id, type }) => ({ itemId: id, itemType: type })),
		})
			.select("itemType itemId likedBy comments._id")
			.lean<(Reactions & { itemId: string; itemType: ItemType })[]>();
		const viewerId = c.get("user")?.id;
		const out: Record<
			string,
			{ commentCount: number; likeCount: number; liked: boolean }
		> = {};
		for (const row of found) {
			out[`${row.itemType}:${row.itemId}`] = {
				commentCount: row.comments.length,
				likeCount: row.likedBy.length,
				liked: viewerId ? row.likedBy.includes(viewerId) : false,
			};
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
	const update = wasLiked
		? { $pull: { likedBy: user.id } }
		: { $addToSet: { likedBy: user.id } };
	const updated = await ItemReaction.findOneAndUpdate(key, update, {
		new: true,
		upsert: !wasLiked,
	})
		.select("likedBy")
		.lean<Pick<Reactions, "likedBy"> | null>();
	return c.json({
		liked: !wasLiked,
		likeCount: updated?.likedBy.length ?? 0,
	});
});

// Every reply of a row, oldest first, for the thread under it or in the sheet.
items.get("/items/:type/:id/comments", async (c) => {
	const item = itemOf(c.req.param("type"), c.req.param("id"));
	if (!item) {
		return c.json({ error: "Invalid item." }, 400);
	}
	const { ItemReaction } = await import("@updatenight/db");
	const found = await ItemReaction.findOne({
		itemId: item.id,
		itemType: item.type,
	})
		.select("comments")
		.lean<Pick<Reactions, "comments"> | null>();
	const comments = found?.comments ?? [];
	const viewerId = c.get("user")?.id;
	return c.json({
		commentCount: comments.length,
		items: comments.map((comment) =>
			publicComment(comment, NO_AUTHOR, viewerId)
		),
	});
});

items.post(
	"/items/:type/:id/comments",
	requireUserMiddleware(),
	zValidator("json", commentInputSchema),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const item = itemOf(c.req.param("type"), c.req.param("id"));
		if (!item) {
			return c.json({ error: "Invalid item." }, 400);
		}
		const profile = await publicProfileOf(user.id);
		if (!profile) {
			return c.json({ error: "Create a public profile before replying." }, 409);
		}
		if (!(await itemExists(item))) {
			return c.json({ error: "Not found." }, 404);
		}
		if (await overWriteBudget("comment", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}

		const { ItemReaction } = await import("@updatenight/db");
		const key = { itemId: item.id, itemType: item.type };
		const { body, parentId } = c.req.valid("json");
		let threadId: string | undefined;
		if (parentId) {
			// An answer to an answer joins the first reply's thread, so threads
			// stay one level deep, as under posts.
			const parent = await ItemReaction.findOne({
				...key,
				"comments._id": parentId,
			})
				.select({ "comments.$": 1 })
				.lean<Pick<Reactions, "comments"> | null>();
			const answered = parent?.comments[0];
			if (!answered) {
				return c.json({ error: "Reply not found." }, 404);
			}
			threadId = answered.parentId ?? answered._id.toString();
		}

		// The first reply makes the row's record; the cap is part of the write
		// itself, so racing replies cannot pass it.
		await ItemReaction.updateOne(
			key,
			{ $setOnInsert: { comments: [], likedBy: [] } },
			{ upsert: true }
		);
		const updated = await ItemReaction.findOneAndUpdate(
			{
				...key,
				[`comments.${MAX_COMMENTS_PER_POST - 1}`]: { $exists: false },
			},
			{
				$push: {
					comments: {
						authorId: user.id,
						authorHandle: profile.handle,
						authorName: profile.displayName,
						body,
						...(threadId ? { parentId: threadId } : {}),
					},
				},
			},
			{ new: true }
		)
			.select("comments")
			.lean<Pick<Reactions, "comments"> | null>();
		if (!updated) {
			return c.json({ error: "This has reached its reply limit." }, 409);
		}
		const comment = updated.comments.at(-1);
		if (!comment) {
			return c.json({ error: "Could not save reply." }, 500);
		}
		return c.json(
			{
				commentCount: updated.comments.length,
				comment: publicComment(comment, NO_AUTHOR, user.id),
			},
			201
		);
	}
);

items.post(
	"/items/:type/:id/comments/:commentId/like",
	requireUserMiddleware(),
	async (c) => {
		const user = c.get("user");
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const item = itemOf(c.req.param("type"), c.req.param("id"));
		const commentId = c.req.param("commentId");
		if (!(item && isObjectId(commentId))) {
			return c.json({ error: "Invalid reply ID." }, 400);
		}
		if (await overWriteBudget("like", user.id)) {
			return c.json(TOO_MANY_WRITES, 429);
		}

		const { ItemReaction } = await import("@updatenight/db");
		const openReply = {
			itemId: item.id,
			itemType: item.type,
			"comments._id": commentId,
		};
		const found = await ItemReaction.findOne(openReply)
			.select({ "comments.$": 1 })
			.lean<Pick<Reactions, "comments"> | null>();
		const reply = found?.comments[0];
		if (!reply) {
			return c.json({ error: "Reply not found." }, 404);
		}

		const wasLiked = (reply.likedBy ?? []).includes(user.id);
		const update = wasLiked
			? { $pull: { "comments.$.likedBy": user.id } }
			: { $addToSet: { "comments.$.likedBy": user.id } };
		await ItemReaction.updateOne(openReply, update);
		const updated = await ItemReaction.findOne(openReply)
			.select({ "comments.$": 1 })
			.lean<Pick<Reactions, "comments"> | null>();
		const likedBy = updated?.comments[0]?.likedBy ?? [];
		return c.json({
			authorLiked: false,
			liked: likedBy.includes(user.id),
			likeCount: likedBy.length,
		});
	}
);

export { items as communityItemRoutes };
