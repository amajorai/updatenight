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

		const [{ semanticSearch }, { connectMongo, Entry }] = await Promise.all([
			import("@updatenight/ai"),
			import("@updatenight/db"),
		]);
		await connectMongo();

		const [searchResults] = await Promise.all([
			semanticSearch(body.q, { kind: body.kind, limit: body.limit }),
			SearchQuota.findOneAndUpdate(
				{ userOrSession, dateUtc },
				{
					$inc: { count: 1 },
					$setOnInsert: { expiresAt: new Date(Date.now() + 7 * 86_400_000) },
				},
				{ upsert: true }
			),
		]);

		if (searchResults.length === 0) {
			return c.json({ items: [], total: 0, query: body.q, blurred: false });
		}

		const entryIds = searchResults.map((r) => r.entryId);
		const entries = (await Entry.find(
			{ _id: { $in: entryIds } },
			{
				_id: 1,
				kind: 1,
				slug: 1,
				name: 1,
				tagline: 1,
				categories: 1,
				tags: 1,
				pricing: 1,
				ogImage: 1,
				status: 1,
			}
		).lean()) as Record<string, unknown>[];

		const entryMap = new Map(
			entries.map((e) => [(e._id as { toString(): string }).toString(), e])
		);

		const items = searchResults
			.map((r): Record<string, unknown> | null => {
				const entry = entryMap.get(r.entryId) as
					| Record<string, unknown>
					| undefined;
				if (!entry) {
					return null;
				}
				return {
					entryId: r.entryId,
					score: r.score,
					kind: entry.kind,
					slug: entry.slug,
					name: entry.name,
					tagline: entry.tagline,
					categories: entry.categories,
					tags: entry.tags,
					pricing: entry.pricing,
					ogImage: entry.ogImage,
					status: entry.status,
				};
			})
			.filter(Boolean);

		return c.json({
			items,
			total: items.length,
			query: body.q,
			blurred: false,
		});
	}
);

export { search };
