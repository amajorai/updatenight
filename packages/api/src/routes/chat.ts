import { zValidator } from "@hono/zod-validator";
import { trustedMutation } from "@updatenight/config/security";
import { Hono } from "hono";
import { z } from "zod";
import {
	checkAndConsumeQuota,
	getOrCreatePersonalOrg,
	getUserTier,
} from "../lib/quota.ts";
import type { AppEnv } from "../types.ts";

const chat = new Hono<AppEnv>();

chat.post(
	"/",
	zValidator(
		"json",
		z.object({
			query: z.string().min(1).max(2000),
			entryIds: z.array(z.string().max(200)).max(24).optional(),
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
			return c.json({ error: "Unauthorized" }, 401);
		}

		const tier = await getUserTier(user.id);
		const orgId = await getOrCreatePersonalOrg(user.id, user.name, user.email);
		const allowed = await checkAndConsumeQuota(orgId, tier, "chat");

		if (!allowed) {
			return c.json({ error: "quota_exceeded", blurred: true }, 429);
		}

		const body = c.req.valid("json");

		const [{ chatWithCatalog }, { connectMongo, Entry }] = await Promise.all([
			import("@updatenight/ai"),
			import("@updatenight/db"),
		]);
		await connectMongo();

		let entries: {
			_id: string;
			name: string;
			tagline: string;
			kind: string;
			slug: string;
		}[] = [];

		if (body.entryIds && body.entryIds.length > 0) {
			const rawEntries = (await Entry.find(
				{ _id: { $in: body.entryIds }, status: "published" },
				{ _id: 1, name: 1, tagline: 1, kind: 1, slug: 1 }
			).lean()) as {
				_id: { toString(): string };
				name: string;
				tagline: string;
				kind: string;
				slug: string;
			}[];
			entries = rawEntries.map((e) => ({
				_id: e._id.toString(),
				name: e.name,
				tagline: e.tagline,
				kind: e.kind,
				slug: e.slug,
			}));
		} else {
			// Use recent published entries as catalog context
			const rawEntries = (await Entry.find(
				{ status: "published" },
				{ _id: 1, name: 1, tagline: 1, kind: 1, slug: 1 }
			)
				.sort({ publishedAt: -1 })
				.limit(100)
				.lean()) as {
				_id: { toString(): string };
				name: string;
				tagline: string;
				kind: string;
				slug: string;
			}[];
			entries = rawEntries.map((e) => ({
				_id: e._id.toString(),
				name: e.name,
				tagline: e.tagline,
				kind: e.kind,
				slug: e.slug,
			}));
		}

		const result = await chatWithCatalog(body.query, entries);

		return c.json(result);
	}
);

export { chat };
