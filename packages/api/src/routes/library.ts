import { zValidator } from "@hono/zod-validator";
import { QUOTAS } from "@updatenight/config";
import { Hono } from "hono";
import { z } from "zod";
import { requireUserMiddleware } from "../middleware/auth.ts";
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

library.post(
	"/saves",
	zValidator(
		"json",
		z.object({
			entryId: z.string().min(1),
			tags: z.array(z.string()).default([]),
			note: z.string().max(4096).optional(),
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
		})
	),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { Save } = await import("@updatenight/db");
		const save = await Save.findOneAndUpdate(
			{ _id: c.req.param("id"), userId: user.id },
			c.req.valid("json"),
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
