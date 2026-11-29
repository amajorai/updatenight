import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
	PublicWriteLimitError,
	publicWriteIdentity,
} from "../lib/public-writes.ts";
import {
	findShareCard,
	publisherShareCounts,
	recordShareEvent,
	SHARE_EVENT_KINDS,
	type ShareEventKind,
	shareEventInput,
	shareSlugSchema,
} from "../lib/share-events.ts";
import type { AppEnv } from "../types.ts";

export interface ShareRouteDeps {
	/** The org id of a publisher, or null when it has none or does not exist. */
	brandOrg: (
		slug: string
	) => Promise<{ brandId: string; orgId: string } | null>;
	findShareCard: typeof findShareCard;
	isOrgMember: (userId: string, orgId: string) => Promise<boolean>;
	publisherShareCounts: typeof publisherShareCounts;
	recordShareEvent: typeof recordShareEvent;
}

const defaultDeps: ShareRouteDeps = {
	brandOrg: async (slug) => {
		const { Brand } = await import("@updatenight/db");
		const brand = (await Brand.findOne({ slug })
			.select("_id orgId")
			.lean()) as { _id: unknown; orgId?: string } | null;
		return brand?.orgId
			? { brandId: String(brand._id), orgId: brand.orgId }
			: null;
	},
	findShareCard,
	isOrgMember: async (userId, orgId) => {
		const { assertOrgMember } = await import("./organizations.ts");
		return (await assertOrgMember(userId, orgId)) !== null;
	},
	publisherShareCounts,
	recordShareEvent,
};

const isShareKind = (value: string): value is ShareEventKind =>
	(SHARE_EVENT_KINDS as readonly string[]).includes(value);

/**
 * Share counts and the public card of a listing.
 *
 * - POST /share-events: count one share. Public, rate limited per visitor and
 *   per day, stores no personal data. Always answers 204 for a listing that
 *   exists, 404 for one that does not, 429 over budget.
 * - GET /share-card/:kind/:slug: name, tagline, logo and saves of a
 *   published listing, for badges, embed cards and oEmbed. Public and the
 *   same for everybody, so it may be cached.
 * - GET /share-counts/publisher/:slug: share counts of a publisher and its
 *   entries, for members of the publisher's organization only.
 */
export function createShareRoutes(deps: ShareRouteDeps = defaultDeps) {
	const share = new Hono<AppEnv>();

	share.post(
		"/share-events",
		zValidator("json", shareEventInput),
		async (c) => {
			const user = c.get("user") as { id: string } | null;
			try {
				const counted = await deps.recordShareEvent(
					c.req.valid("json"),
					publicWriteIdentity(c.req.raw.headers, user?.id)
				);
				return counted
					? c.body(null, 204)
					: c.json({ error: "Not found" }, 404);
			} catch (error) {
				if (error instanceof PublicWriteLimitError) {
					return c.json({ error: error.message }, 429);
				}
				throw error;
			}
		}
	);

	share.get("/share-card/:kind/:slug", async (c) => {
		const { kind, slug } = c.req.param();
		if (!(isShareKind(kind) && shareSlugSchema.safeParse(slug).success)) {
			return c.json({ error: "Not found" }, 404);
		}
		const card = await deps.findShareCard(kind, slug);
		if (!card) {
			return c.json({ error: "Not found" }, 404);
		}
		c.header("Cache-Control", "public, max-age=300, s-maxage=3600");
		return c.json(card);
	});

	share.get("/share-counts/publisher/:slug", async (c) => {
		const user = c.get("user") as { id: string } | null;
		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}
		const { slug } = c.req.param();
		if (!shareSlugSchema.safeParse(slug).success) {
			return c.json({ error: "Not found" }, 404);
		}
		const brand = await deps.brandOrg(slug);
		if (!(brand && (await deps.isOrgMember(user.id, brand.orgId)))) {
			return c.json({ error: "Forbidden" }, 403);
		}
		c.header("Cache-Control", "private, no-store");
		return c.json(await deps.publisherShareCounts(brand.brandId));
	});

	return share;
}

export const share = createShareRoutes();
