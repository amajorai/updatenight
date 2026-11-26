import { zValidator } from "@hono/zod-validator";
import { QUOTAS } from "@updatenight/config";
import { Hono } from "hono";
import { z } from "zod";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const library = new Hono<AppEnv>();

library.use("*", requireUserMiddleware());

library.get("/", async (c) => {
	const user = c.get("user") as { id: string };
	const { Save } = await import("@updatenight/db");
	const saves = await Save.find({ userId: user.id })
		.sort({ createdAt: -1 })
		.populate("entryId")
		.lean();
	return c.json(saves);
});

async function getUserIsPro(userId: string): Promise<boolean> {
	const { Subscription } = await import("@updatenight/db");
	const sub = (await Subscription.findOne({ userId }).lean()) as {
		tier?: string;
		status?: string;
	} | null;
	return sub?.status === "active" && sub?.tier !== "free";
}

// Collections CRUD
library.get("/collections", async (c) => {
	const user = c.get("user") as { id: string };
	const { Collection } = await import("@updatenight/db");
	const collections = await Collection.find({ userId: user.id })
		.sort({ createdAt: -1 })
		.lean();
	return c.json(collections);
});

library.post(
	"/collections",
	zValidator("json", z.object({ name: z.string().min(1).max(100) })),
	async (c) => {
		const user = c.get("user") as { id: string };
		const isPro = await getUserIsPro(user.id);
		if (!isPro) {
			return c.json({ error: "Folders are a Pro feature", upgrade: true }, 402);
		}
		const { Collection } = await import("@updatenight/db");
		const { name } = c.req.valid("json");
		const col = await Collection.create({ userId: user.id, name: name.trim() });
		return c.json(col, 201);
	}
);

library.delete("/collections/:id", async (c) => {
	const user = c.get("user") as { id: string };
	const { Collection, Save } = await import("@updatenight/db");
	await Collection.findOneAndDelete({
		_id: c.req.param("id"),
		userId: user.id,
	});
	await Save.updateMany(
		{ userId: user.id },
		{ $pull: { collectionIds: c.req.param("id") } }
	);
	return c.json({ ok: true });
});

library.post(
	"/saves",
	zValidator(
		"json",
		z.object({
			entryId: z.string().min(1),
			tags: z.array(z.string()).default([]),
			note: z.string().max(4096).optional(),
			collectionIds: z.array(z.string()).default([]),
		})
	),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { Save } = await import("@updatenight/db");
		const count = await Save.countDocuments({ userId: user.id });
		if (count >= QUOTAS.freeSaveMax) {
			return c.json({ error: "Save limit reached", upgrade: true }, 402);
		}
		const body = c.req.valid("json");
		const save = await Save.create({ userId: user.id, ...body });
		return c.json(save, 201);
	}
);

library.patch(
	"/saves/:id",
	zValidator(
		"json",
		z.object({
			tags: z.array(z.string()).optional(),
			note: z.string().max(4096).optional(),
			collectionIds: z.array(z.string()).optional(),
		})
	),
	async (c) => {
		const user = c.get("user") as { id: string };
		const body = c.req.valid("json");
		// Strip collectionIds for free users — data is preserved, just not writable
		if (body.collectionIds !== undefined) {
			const isPro = await getUserIsPro(user.id);
			if (!isPro) {
				(body as Partial<typeof body>).collectionIds = undefined;
			}
		}
		const { Save } = await import("@updatenight/db");
		const save = await Save.findOneAndUpdate(
			{ _id: c.req.param("id"), userId: user.id },
			body,
			{ new: true }
		);
		if (!save) {
			return c.json({ error: "Not found" }, 404);
		}
		return c.json(save);
	}
);

library.delete("/saves/:id", async (c) => {
	const user = c.get("user") as { id: string };
	const { Save } = await import("@updatenight/db");
	await Save.findOneAndDelete({ _id: c.req.param("id"), userId: user.id });
	return c.json({ ok: true });
});

library.get("/saves/check", async (c) => {
	const user = c.get("user") as { id: string };
	const { Save } = await import("@updatenight/db");
	const entryId = c.req.query("entryId");
	const rawSave = await Save.findOne({ userId: user.id, entryId }).lean();
	// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
	const save = rawSave as any;
	if (!save) {
		return c.json({ saved: false });
	}
	return c.json({ saved: true, saveId: save._id.toString() });
});

library.delete("/saves/by-entry/:entryId", async (c) => {
	const user = c.get("user") as { id: string };
	const { Save } = await import("@updatenight/db");
	await Save.findOneAndDelete({
		userId: user.id,
		entryId: c.req.param("entryId"),
	});
	return c.json({ ok: true });
});

export { library };
