import { zValidator } from "@hono/zod-validator";
import { QUOTAS } from "@updatenight/config";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types.ts";

const search = new Hono<AppEnv>();

search.post(
	"/",
	zValidator(
		"json",
		z.object({
			q: z.string().min(1).max(500),
			kind: z.enum(["tool", "skill", "mcp"]).optional(),
			limit: z.coerce.number().max(50).default(24),
		})
	),
	async (c) => {
		const user = c.get("user") as { id: string } | null;
		const sessionId = c.req.header("x-session-id") ?? "anon";
		const userOrSession = user?.id ?? sessionId;

		const { SearchQuota } = await import("@updatenight/db");
		const dateUtc = new Date().toISOString().slice(0, 10);
		const quota = await SearchQuota.findOne({ userOrSession, dateUtc });
		const count = quota?.count ?? 0;

		if (count >= QUOTAS.freeSearchPerDay) {
			return c.json({ blurred: true, count: 0 }, 200);
		}

		const body = c.req.valid("json");

		// Quota check passed — would embed and search here (requires @updatenight/ai)
		// Stub: return empty results until @updatenight/ai is wired
		await SearchQuota.findOneAndUpdate(
			{ userOrSession, dateUtc },
			{
				$inc: { count: 1 },
				$setOnInsert: { expiresAt: new Date(Date.now() + 7 * 86_400_000) },
			},
			{ upsert: true }
		);

		return c.json({ items: [], total: 0, query: body.q, blurred: false });
	}
);

export { search };
