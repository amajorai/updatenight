// Work on many entries at once, a fresh look by the AI, and update requests.
// Mounted in admin.ts, behind its guard: admins only.

import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { componentPreviewSchema } from "../lib/admin-entry-schemas.ts";
import { notifyEntriesPublished } from "../lib/indexnow-publish.ts";
import type { AppEnv } from "../types.ts";

const admin = new Hono<AppEnv>();

admin.post(
	"/entries/bulk-publish",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Entry } = await import("@updatenight/db");
		const { processEntryById } = await import("@updatenight/ai");
		const { ids } = c.req.valid("json");
		const components = await Entry.find({
			_id: { $in: ids },
			kind: "component",
		})
			.select("parentLibraryId componentPreview")
			.lean();
		const parentIds = [
			...new Map(
				components.map((item) => [
					item.parentLibraryId?.toString(),
					item.parentLibraryId,
				])
			).values(),
		].filter(Boolean);
		if (parentIds.length > 0) {
			const publishedParentCount = await Entry.countDocuments({
				_id: { $in: parentIds },
				kind: "component-library",
				status: "published",
			});
			if (publishedParentCount !== parentIds.length) {
				return c.json(
					{ error: "Publish each component library before its components" },
					400
				);
			}
		}
		const componentsMissingPreview = components.filter(
			(component) =>
				!componentPreviewSchema.safeParse(component.componentPreview).success
		).length;
		if (componentsMissingPreview > 0) {
			return c.json(
				{
					error: `${componentsMissingPreview} selected component${componentsMissingPreview === 1 ? " needs" : "s need"} a live demo or preview image/video before publishing`,
				},
				400
			);
		}
		await Entry.updateMany(
			{ _id: { $in: ids } },
			{ status: "published", publishedAt: new Date() }
		);
		notifyEntriesPublished(ids).catch(() => {
			/* fire-and-forget, off unless INDEXNOW_ENABLED */
		});
		for (const id of ids) {
			processEntryById(id).catch(() => {
				/* fire-and-forget */
			});
		}
		return c.json({ ok: true });
	}
);

admin.post(
	"/entries/bulk-archive",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Entry } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await Entry.updateMany({ _id: { $in: ids } }, { status: "archived" });
		const libraries = await Entry.find({
			_id: { $in: ids },
			kind: "component-library",
		})
			.select("_id")
			.lean();
		if (libraries.length > 0) {
			await Entry.updateMany(
				{
					kind: "component",
					parentLibraryId: { $in: libraries.map((item) => item._id) },
				},
				{ $set: { status: "archived" } }
			);
		}
		return c.json({ ok: true });
	}
);

admin.post(
	"/entries/bulk-hard-delete",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { Entry, Save, Sponsorship, News } = await import("@updatenight/db");
		const { ids } = c.req.valid("json");
		await Promise.all([
			Entry.deleteMany({ _id: { $in: ids } }),
			Save.deleteMany({ entryId: { $in: ids } }),
			Sponsorship.deleteMany({ entryId: { $in: ids } }),
			News.updateMany(
				{ entries: { $in: ids } },
				{ $pull: { entries: { $in: ids } } }
			),
		]);
		return c.json({ ok: true });
	}
);

admin.post(
	"/entries/bulk-process",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { processEntryById } = await import("@updatenight/ai");
		const { ids } = c.req.valid("json");
		for (const id of ids) {
			processEntryById(id)
				.then((r) => {
					if (!r.ok) {
						console.error(`[admin] processEntryById ${id} failed:`, r.error);
					}
				})
				.catch((err) => {
					console.error(`[admin] processEntryById ${id} threw:`, err);
				});
		}
		return c.json({ ok: true });
	}
);

admin.post("/entries/:id/process", async (c) => {
	const { processEntryById } = await import("@updatenight/ai");
	const id = c.req.param("id");
	processEntryById(id)
		.then((r) => {
			if (!r.ok) {
				console.error(`[admin] processEntryById ${id} failed:`, r.error);
			}
		})
		.catch((err) => {
			console.error(`[admin] processEntryById ${id} threw:`, err);
		});
	return c.json({ ok: true });
});

admin.get("/entries/:id/update-requests", async (c) => {
	const { UpdateRequest } = await import("@updatenight/db");
	const id = c.req.param("id");
	const requests = await UpdateRequest.find({ entryId: id })
		.sort({ createdAt: -1 })
		.lean();
	return c.json(requests);
});

admin.patch(
	"/entries/:id/update-requests/:reqId",
	zValidator("json", z.object({ status: z.enum(["resolved", "dismissed"]) })),
	async (c) => {
		const { UpdateRequest } = await import("@updatenight/db");
		const reqId = c.req.param("reqId");
		const { status } = c.req.valid("json");
		const req = await UpdateRequest.findByIdAndUpdate(
			reqId,
			{ status },
			{ new: true }
		);
		if (!req) {
			return c.json({ error: "Not found" }, 404);
		}
		return c.json(req);
	}
);

export { admin as adminEntryBulk };
