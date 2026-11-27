import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";

const news = new Hono();

/** Fields a news list item carries by default; `fields=full` returns all. */
export const NEWS_LIST_FIELDS =
	"title summary sourceUrl sourceName postedAt topics category sentiment whyItMatters";

news.get(
	"/",
	zValidator(
		"query",
		z.object({
			days: z.coerce.number().int().min(1).max(3650).default(7),
			page: z.coerce.number().int().min(1).max(10_000).default(1),
			limit: z.coerce.number().int().min(1).max(200).default(50),
			fields: z.enum(["list", "full"]).default("list"),
		})
	),
	async (c) => {
		const { days, page, limit, fields } = c.req.valid("query");
		const { News } = await import("@updatenight/db");
		const since = new Date(Date.now() - days * 86_400_000);
		const skip = (page - 1) * limit;
		const listQuery = News.find({
			status: "published",
			postedAt: { $gte: since },
		})
			.sort({ postedAt: -1 })
			.skip(skip)
			.limit(limit);
		if (fields === "list") {
			listQuery.select(NEWS_LIST_FIELDS);
		}
		const [items, total] = await Promise.all([
			listQuery.lean(),
			News.countDocuments({ status: "published", postedAt: { $gte: since } }),
		]);
		return c.json({ items, total, page, limit });
	}
);

export { news };
