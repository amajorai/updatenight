import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types.ts";

const entries = new Hono<AppEnv>();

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
			limit: z.coerce.number().max(200).default(24),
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

entries.post(
	"/lookup",
	zValidator("json", z.object({ urls: z.array(z.string()).max(30) })),
	async (c) => {
		const { urls } = c.req.valid("json");
		const { Entry } = await import("@updatenight/db");
		const items = await Entry.find(
			{ homepageUrl: { $in: urls }, status: "published" },
			{
				_id: 1,
				kind: 1,
				slug: 1,
				name: 1,
				tagline: 1,
				categories: 1,
				homepageUrl: 1,
				ogImage: 1,
			}
		).lean();
		return c.json({ items });
	}
);

entries.post("/:kind/:slug/view", async (c) => {
	const { kind, slug } = c.req.param();
	const { Entry, View } = await import("@updatenight/db");
	const entry = (await Entry.findOne({ kind, slug }).select("_id").lean()) as {
		_id: { toString(): string };
	} | null;
	if (!entry) {
		return c.json({ error: "Not found" }, 404);
	}
	const entryId = entry._id.toString();

	const ip =
		c.req.header("x-forwarded-for")?.split(",")[0].trim() ||
		c.req.header("x-real-ip") ||
		"unknown";
	const { createHash } = await import("node:crypto");
	const ipHash = createHash("sha256")
		.update(`${ip}:updatenight`)
		.digest("hex")
		.slice(0, 16);

	const user = c.get("user") as { id: string } | null;
	const userId = user?.id ?? null;

	// Unique = one count per account (when logged in) or per IP, for the
	// lifetime of the retained view history. Refreshing never inflates it,
	// unlike viewCount which increments on every hit.
	const dedupFilter = userId ? { entryId, userId } : { entryId, ipHash };

	const priorView = await View.findOne(dedupFilter).select("_id").lean();
	const isUnique = !priorView;

	await View.create({ entryId, userId, ipHash });
	await Entry.findByIdAndUpdate(entryId, {
		$inc: {
			viewCount: 1,
			...(isUnique ? { uniqueViewCount: 1 } : {}),
		},
	});

	return c.json({ ok: true });
});

entries.post(
	"/:kind/:slug/update-requests",
	zValidator(
		"json",
		z.object({
			reasons: z.array(z.string()),
			comment: z.string().max(2000).optional(),
		})
	),
	async (c) => {
		const { kind, slug } = c.req.param();
		const { Entry, UpdateRequest } = await import("@updatenight/db");
		const entry = (await Entry.findOne({ kind, slug })
			.select("_id")
			.lean()) as { _id: { toString(): string } } | null;
		if (!entry) {
			return c.json({ error: "Not found" }, 404);
		}
		const body = c.req.valid("json");
		await UpdateRequest.create({
			entryId: entry._id.toString(),
			reasons: body.reasons,
			comment: body.comment?.trim() || undefined,
		});
		return c.json({ ok: true }, 201);
	}
);

export { entries };
