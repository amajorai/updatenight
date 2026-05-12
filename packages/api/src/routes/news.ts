import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";

const news = new Hono();

news.get(
	"/",
	zValidator(
		"query",
		z.object({
			days: z.coerce.number().default(7),
			page: z.coerce.number().default(1),
			limit: z.coerce.number().max(200).default(50),
		})
	),
	async (c) => {
		const { days, page, limit } = c.req.valid("query");
		const { News } = await import("@updatenight/db");
		const since = new Date(Date.now() - days * 86_400_000);
		const skip = (page - 1) * limit;
		const [items, total] = await Promise.all([
			News.find({ status: "published", postedAt: { $gte: since } })
				.sort({ postedAt: -1 })
				.skip(skip)
				.limit(limit)
				.lean(),
			News.countDocuments({ status: "published", postedAt: { $gte: since } }),
		]);
		return c.json({ items, total, page, limit });
	}
);

export { news };
