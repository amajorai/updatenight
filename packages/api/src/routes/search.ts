import { zValidator } from "@hono/zod-validator";
import { trustedApiMutation } from "@updatenight/config/security";
import { CATALOG_ENTRY_KINDS } from "@updatenight/types/entry";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import {
	SEMANTIC_SEARCH_UNAVAILABLE,
	semanticSearchAvailable,
} from "../lib/capabilities.ts";
import {
	admitAnonymousSearch,
	publicWriteIdentity,
	reserveAnonymousEmbedding,
	SearchLimitError,
} from "../lib/public-writes.ts";
import {
	consumeQuota,
	getOrCreatePersonalOrg,
	getUserTier,
} from "../lib/quota.ts";
import type { AppEnv } from "../types.ts";

const search = new Hono<AppEnv>();

type LimitReason = "anonymous_limit" | "daily_limit" | "global_budget";

const LIMIT_MESSAGES: Record<LimitReason, string> = {
	anonymous_limit:
		"Search limit for visitors reached. Sign in for a higher limit or try again later.",
	daily_limit: "Daily search limit of your plan reached.",
	global_budget:
		"Search for visitors is busy right now. Sign in or try again later.",
};

// The one answer of a limited search: 429 with a reason a client can act on.
function limited(
	c: Context<AppEnv>,
	reason: LimitReason,
	retryAfterSeconds: number
) {
	c.header("Retry-After", String(retryAfterSeconds));
	return c.json(
		{ error: LIMIT_MESSAGES[reason], reason, retryAfterSeconds },
		429
	);
}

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
		if (!trustedApiMutation(c.req.raw.headers, c.req.url, process.env)) {
			return c.json({ error: "Forbidden origin" }, 403);
		}
		// Without an embedding provider nothing is charged and nothing runs.
		if (!semanticSearchAvailable()) {
			return c.json(SEMANTIC_SEARCH_UNAVAILABLE, 503);
		}
		const user = c.get("user") as {
			id: string;
			name?: string | null;
			email: string;
		} | null;

		if (user) {
			// Signed in: the limit of the account's plan.
			const tier = await getUserTier(user.id);
			const orgId = await getOrCreatePersonalOrg(
				user.id,
				user.name,
				user.email
			);
			const decision = await consumeQuota(orgId, tier, "search");
			if (!decision.allowed) {
				return limited(c, "daily_limit", decision.retryAfterSeconds);
			}
		} else {
			// Visitor: a limit per address. The address comes from the same
			// helper as the other public writes.
			try {
				await admitAnonymousSearch(
					publicWriteIdentity(c.req.raw.headers, null)
				);
			} catch (error) {
				if (error instanceof SearchLimitError) {
					return limited(c, error.reason, error.retryAfterSeconds);
				}
				throw error;
			}
		}

		const body = c.req.valid("json");

		const [{ semanticSearch }, { connectMongo, Entry }] = await Promise.all([
			import("@updatenight/ai"),
			import("@updatenight/db"),
		]);
		await connectMongo();

		let searchResults: Awaited<ReturnType<typeof semanticSearch>>;
		try {
			searchResults = await semanticSearch(body.q, {
				kind: body.kind,
				limit: body.limit,
				// Visitors share one daily budget of provider calls. It is
				// charged only when the query is not in the cache, right
				// before the call. Accounts are bounded by their own limit.
				beforeUncachedEmbedding: user ? undefined : reserveAnonymousEmbedding,
			});
		} catch (error) {
			if (error instanceof SearchLimitError) {
				return limited(c, error.reason, error.retryAfterSeconds);
			}
			throw error;
		}

		if (searchResults.length === 0) {
			return c.json({ items: [], total: 0, query: body.q, blurred: false });
		}

		const entryIds = searchResults.map((r) => r.entryId);
		const entries = (await Entry.find(
			// Only published entries are ever returned, to visitors and accounts.
			{ _id: { $in: entryIds }, status: "published" },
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
