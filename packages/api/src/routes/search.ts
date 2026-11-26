import { zValidator } from "@hono/zod-validator";
import { trustedMutation } from "@updatenight/config/security";
import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import { Hono } from "hono";
import { z } from "zod";
import {
	checkAndConsumeQuota,
	getOrCreatePersonalOrg,
	getUserTier,
} from "../lib/quota.ts";
import type { AppEnv } from "../types.ts";

const search = new Hono<AppEnv>();

search.post(
	"/",
	zValidator(
		"json",
		z.object({
			q: z.string().min(1).max(500),
			kind: z.enum(CATALOG_ENTRY_KINDS).optional(),
			limit: z.coerce.number().min(1).max(50).default(24),
		})
	),
	async (c) => {
		if (
			!trustedMutation(c.req.raw.headers, c.req.url, [
				process.env.CORS_ORIGIN ?? "",
			])
		) {
			return c.json({ error: "Forbidden origin" }, 403);
		}
		const user = c.get("user") as {
			id: string;
			name?: string | null;
			email: string;
		} | null;

		if (!user) {
			return c.json({ blurred: true, count: 0 }, 200);
		}

		const tier = await getUserTier(user.id);
		const orgId = await getOrCreatePersonalOrg(user.id, user.name, user.email);
		const allowed = await checkAndConsumeQuota(orgId, tier, "search");

		if (!allowed) {
			return c.json({ blurred: true, count: 0 }, 200);
		}

		const body = c.req.valid("json");

		const [{ semanticSearch }, { connectMongo, Entry }] = await Promise.all([
			import("@updatenight/ai"),
			import("@updatenight/db"),
		]);
		await connectMongo();

		const searchResults = await semanticSearch(body.q, {
			kind: body.kind,
			limit: body.limit,
		});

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
				homepageUrl: 1,
				screenshots: 1,
				componentLibrarySlug: 1,
				componentSlug: 1,
				componentPreview: 1,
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
					_id: r.entryId,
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
					homepageUrl: entry.homepageUrl,
					screenshots: entry.screenshots,
					componentLibrarySlug: entry.componentLibrarySlug,
					componentSlug: entry.componentSlug,
					componentPreview: entry.componentPreview,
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
