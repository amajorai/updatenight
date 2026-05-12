import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";

const entries = new Hono();

entries.get(
	"/",
	zValidator(
		"query",
		z.object({
			kind: z.enum(["tool", "skill", "mcp"]).optional(),
			category: z.string().optional(),
			pricing: z.string().optional(),
			q: z.string().optional(),
			page: z.coerce.number().default(1),
			limit: z.coerce.number().max(100).default(24),
		})
	),
	async (c) => {
		const { kind, category, pricing, q, page, limit } = c.req.valid("query");
		const { Entry } = await import("@updatenight/db");
		const filter: Record<string, unknown> = { status: "published" };
		if (kind) {
			filter.kind = kind;
		}
		if (category) {
			filter.categories = category;
		}
		if (pricing) {
			filter.pricing = pricing;
		}
		if (q) {
			filter.$text = { $search: q };
		}

		const skip = (page - 1) * limit;
		const [items, total] = await Promise.all([
			Entry.find(filter)
				.sort({ publishedAt: -1 })
				.skip(skip)
				.limit(limit)
				.lean(),
			Entry.countDocuments(filter),
		]);

		return c.json({
			items,
			total,
			page,
			limit,
			pages: Math.ceil(total / limit),
		});
	}
);

entries.get("/:kind/:slug", async (c) => {
	const { kind, slug } = c.req.param();
	const { Entry } = await import("@updatenight/db");
	const entry = await Entry.findOne({ kind, slug, status: "published" }).lean();
	if (!entry) {
		return c.json({ error: "Not found" }, 404);
	}
	return c.json(entry);
});

export { entries };
