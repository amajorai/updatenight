import { zValidator } from "@hono/zod-validator";
import { fetchPublicHtml } from "@updatenight/scraper";
import { Hono } from "hono";
import { z } from "zod";
import {
	requireRoleMiddleware,
	requireUserMiddleware,
} from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const toolRequests = new Hono<AppEnv>();

const TITLE_REGEX = /<title[^>]*>([^<]+)<\/title>/i;
const HTML_ENTITIES: Record<string, string> = {
	"&amp;": "&",
	"&apos;": "'",
	"&#39;": "'",
	"&gt;": ">",
	"&lt;": "<",
	"&quot;": '"',
};
const HTML_ENTITY_PATTERN = /&(amp|apos|#39|gt|lt|quot);/gi;

function decodeHtmlEntities(value: string): string {
	return value.replace(
		HTML_ENTITY_PATTERN,
		(entity) => HTML_ENTITIES[entity.toLowerCase()] ?? entity
	);
}

// POST /tool-requests/og-preview — public, scrape OG data from URL
toolRequests.post(
	"/og-preview",
	zValidator("json", z.object({ url: z.string().url() })),
	async (c) => {
		const { url } = c.req.valid("json");
		try {
			const { html } = await fetchPublicHtml(url);

			function getMeta(property: string): string | null {
				const byProperty = html.match(
					new RegExp(
						`<meta[^>]+property=["']${property}["'][^>]+content=["']([^"']+)["']`,
						"i"
					)
				);
				if (byProperty?.[1]) {
					return byProperty[1];
				}
				const reverse = html.match(
					new RegExp(
						`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${property}["']`,
						"i"
					)
				);
				return reverse?.[1] ?? null;
			}

			function getMetaName(name: string): string | null {
				const byName = html.match(
					new RegExp(
						`<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']+)["']`,
						"i"
					)
				);
				if (byName?.[1]) {
					return byName[1];
				}
				const reverse = html.match(
					new RegExp(
						`<meta[^>]+content=["']([^"']+)["'][^>]+name=["']${name}["']`,
						"i"
					)
				);
				return reverse?.[1] ?? null;
			}

			const ogTitle =
				getMeta("og:title") ??
				getMeta("twitter:title") ??
				html.match(TITLE_REGEX)?.[1]?.trim() ??
				null;
			const ogDescription =
				getMeta("og:description") ??
				getMeta("twitter:description") ??
				getMetaName("description") ??
				null;
			const ogImage =
				getMeta("og:image") ?? getMeta("twitter:image:src") ?? null;

			return c.json({
				ogTitle: ogTitle ? decodeHtmlEntities(ogTitle) : null,
				ogDescription: ogDescription ? decodeHtmlEntities(ogDescription) : null,
				ogImage: ogImage ? decodeHtmlEntities(ogImage) : null,
			});
		} catch {
			return c.json({ ogTitle: null, ogDescription: null, ogImage: null });
		}
	}
);

// POST /tool-requests — submit a tool request (authenticated)
toolRequests.post(
	"/",
	requireUserMiddleware(),
	zValidator(
		"json",
		z.object({
			url: z.string().url(),
			ogTitle: z.string().optional().nullable(),
			ogDescription: z.string().optional().nullable(),
			ogImage: z.string().optional().nullable(),
			note: z.string().max(1000).optional(),
		})
	),
	async (c) => {
		const user = c.get("user") as { id: string };
		const body = c.req.valid("json");
		const { ToolRequest } = await import("@updatenight/db");
		await ToolRequest.create({
			url: body.url,
			ogTitle: body.ogTitle ?? undefined,
			ogDescription: body.ogDescription ?? undefined,
			ogImage: body.ogImage ?? undefined,
			userId: user.id,
			note: body.note ?? undefined,
			status: "pending",
		});
		return c.json({ ok: true }, 201);
	}
);

// Admin routes — guard all /admin/* paths
toolRequests.use(
	"/admin/*",
	requireUserMiddleware(),
	requireRoleMiddleware("admin")
);
toolRequests.use(
	"/admin",
	requireUserMiddleware(),
	requireRoleMiddleware("admin")
);

// GET /tool-requests/admin — list all tool requests
toolRequests.get("/admin", async (c) => {
	const { ToolRequest } = await import("@updatenight/db");
	const requests = await ToolRequest.find({})
		.sort({ createdAt: -1 })
		.limit(500)
		.lean();
	return c.json(requests);
});

// POST /tool-requests/admin/:id/reviewed
toolRequests.post("/admin/:id/reviewed", async (c) => {
	const { ToolRequest } = await import("@updatenight/db");
	await ToolRequest.findByIdAndUpdate(c.req.param("id"), {
		status: "reviewed",
	});
	return c.json({ ok: true });
});

// POST /tool-requests/admin/bulk-reviewed
toolRequests.post(
	"/admin/bulk-reviewed",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { ids } = c.req.valid("json");
		const { ToolRequest } = await import("@updatenight/db");
		await ToolRequest.updateMany(
			{ _id: { $in: ids } },
			{ $set: { status: "reviewed" } }
		);
		return c.json({ ok: true });
	}
);

// POST /tool-requests/admin/bulk-delete
toolRequests.post(
	"/admin/bulk-delete",
	zValidator("json", z.object({ ids: z.array(z.string()) })),
	async (c) => {
		const { ids } = c.req.valid("json");
		const { ToolRequest } = await import("@updatenight/db");
		await ToolRequest.deleteMany({ _id: { $in: ids } });
		return c.json({ ok: true });
	}
);

export { toolRequests };
