import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { requireUserMiddleware } from "../middleware/auth.ts";
import type { AppEnv } from "../types.ts";

const profile = new Hono<AppEnv>();
profile.use("*", requireUserMiddleware());

profile.patch(
	"/",
	zValidator("json", z.object({ name: z.string().min(1).max(100) })),
	async (c) => {
		const user = c.get("user") as { id: string };
		const { User } = await import("@updatenight/db");
		const { name } = c.req.valid("json");
		const updated = await User.findByIdAndUpdate(
			user.id,
			{ name },
			{ new: true }
		)
			.select("-password")
			.lean();
		if (!updated) {
			return c.json({ error: "Not found" }, 404);
		}
		return c.json(updated);
	}
);

export { profile };
