import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import {
	adminNewsCreateSchema,
	adminNewsPatchSchema,
} from "../lib/admin-content-schemas.ts";
import { notifyNewsPublished } from "../lib/indexnow-publish.ts";
import {
	linkCreatedStory,
	relinkEditedStory,
	storyBeforeEdit,
} from "../lib/story-outlet-link.ts";
import {
	keyOfMovedStory,
	linkTaken,
	sourceKeyOf,
} from "../lib/story-source-key.ts";
import { uniqueWrite } from "../lib/unique-write.ts";
import type { AppEnv } from "../types.ts";
import { literal } from "./admin-deals-shared.ts";

/**
 * Admin routes of the news stories: the list, create, edit and delete of
 * one story, and the bulk actions. Mounted under the admin router, which
 * checks the admin role.
 */
const adminNews = new Hono<AppEnv>();

adminNews.get("/news", async (c) => {
	const { News } = await import("@updatenight/db");
	const q = c.req.query("q")?.trim();
	const text = { $options: "i", $regex: literal(q ?? "") };
	// Repeats merged into another story are kept for their links only.
	const news = await News.find({
		status: { $ne: "archived" },
		...(q
			? { $or: [{ title: text }, { sourceName: text }, { sourceUrl: text }] }
			: {}),
	})
		.sort({ createdAt: -1 })
		.limit(100)
		.lean();
	return c.json(news);
});

adminNews.post(
	"/news",
	zValidator("json", adminNewsCreateSchema),
	async (c) => {
		const { News, AuditLog } = await import("@updatenight/db");
		const user = c.get("user") as { id: string };
		const body = c.req.valid("json");
		// One story per source page, the same rule the scraper follows.
		const sourceKey = sourceKeyOf(body.sourceUrl);
		const taken = await linkTaken(sourceKey);
		if (taken) {
			return c.json(taken, 409);
		}
		// A story from the admin form is curated: a person picked it.
		const item = await News.create({
			...body,
			sourceKey,
			source: { kind: "manual" },
			ingestedAt: new Date(),
		});
		// After the story is stored, so a refused story makes no outlet profile.
		await linkCreatedStory(item);
		await AuditLog.create({
			actorId: user.id,
			action: "news.create",
			targetId: item._id.toString(),
		});
		if (item.status === "published") {
			notifyNewsPublished([item._id.toString()]).catch(() => {
				/* fire-and-forget, off unless INDEXNOW_ENABLED */
			});
		}
		return c.json(item, 201);
	}
);

adminNews.patch(
	"/news/:id",
	zValidator("json", adminNewsPatchSchema),
	async (c) => {
		const { News, AuditLog } = await import("@updatenight/db");
		const user = c.get("user") as { id: string };
		const body = c.req.valid("json");
		const id = c.req.param("id");
		const before = await storyBeforeEdit(id, body);
		// With another link the story also moves to the key of that link.
		const sourceKey = await keyOfMovedStory(id, body.sourceUrl);
		const taken = sourceKey ? await linkTaken(sourceKey, id) : null;
		if (taken) {
			return c.json(taken, 409);
		}
		const saved = await uniqueWrite(() =>
			News.findByIdAndUpdate(
				id,
				{ $set: { ...body, ...(sourceKey ? { sourceKey } : {}) } },
				{ new: true }
			)
		);
		if (saved.taken) {
			// Another story took the link since it was looked up.
			return c.json({ error: "This link is already a story." }, 409);
		}
		const item = saved.value;
		if (!item) {
			return c.json({ error: "Not found" }, 404);
		}
		await relinkEditedStory(item, before);
		await AuditLog.create({
			actorId: user.id,
			action: "news.update",
			targetId: item._id.toString(),
		});
		if (item.status === "published") {
			notifyNewsPublished([item._id.toString()]).catch(() => {
				/* fire-and-forget, off unless INDEXNOW_ENABLED */
			});
		}
		return c.json(item);
	}
);

adminNews.delete("/news/:id", async (c) => {
	const { News, AuditLog } = await import("@updatenight/db");
	const user = c.get("user") as { id: string };
	await News.findByIdAndDelete(c.req.param("id"));
	await AuditLog.create({
		actorId: user.id,
		action: "news.delete",
		targetId: c.req.param("id"),
	});
	return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// News bulk operations
// ---------------------------------------------------------------------------

adminNews.post(
	"/news/bulk-delete",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { News } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await News.deleteMany({ _id: { $in: ids } });
		return c.json({ ok: true });
	}
);

adminNews.post(
	"/news/bulk-publish",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { News } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		// The list the admin picked from may be older than the last cleanup:
		// a repeat merged into another story since then stays archived, and the
		// admin is told so, as for entries.
		const merged = await News.countDocuments({
			_id: { $in: ids },
			duplicateOf: { $ne: null },
		});
		if (merged > 0) {
			return c.json(
				{
					error: `${merged} selected ${merged === 1 ? "story was" : "stories were"} merged into another one. Reload the list.`,
				},
				409
			);
		}
		const drafts = { _id: { $in: ids }, status: "draft" };
		const waiting = await News.find(drafts).select("_id").lean();
		await News.updateMany(drafts, { status: "published" });
		notifyNewsPublished(waiting.map((story) => String(story._id))).catch(() => {
			/* fire-and-forget, off unless INDEXNOW_ENABLED */
		});
		return c.json({ ok: true });
	}
);

adminNews.post(
	"/news/bulk-process",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { processNewsById } = await import("@updatenight/ai");
		const { ids } = c.req.valid("json");
		for (const id of ids) {
			processNewsById(id)
				.then((r) => {
					if (!r.ok) {
						console.error(`[admin] processNewsById ${id} failed:`, r.error);
					}
				})
				.catch((err) => {
					console.error(`[admin] processNewsById ${id} threw:`, err);
				});
		}
		return c.json({ ok: true });
	}
);

adminNews.post("/news/:id/process", async (c) => {
	const { processNewsById } = await import("@updatenight/ai");
	const id = c.req.param("id");
	processNewsById(id)
		.then((r) => {
			if (!r.ok) {
				console.error(`[admin] processNewsById ${id} failed:`, r.error);
			}
		})
		.catch((err) => {
			console.error(`[admin] processNewsById ${id} threw:`, err);
		});
	return c.json({ ok: true });
});

export { adminNews };
