import { zValidator } from "@hono/zod-validator";
import { trustedApiMutation } from "@updatenight/config/security";
import type { Entry } from "@updatenight/types";
import { Hono } from "hono";
import { z } from "zod";
import { CHAT_UNAVAILABLE, chatAvailable } from "../lib/capabilities.ts";
import { connectedDb } from "../lib/connected-db.ts";
import {
	checkAndConsumeQuota,
	getOrCreatePersonalOrg,
	getUserTier,
} from "../lib/quota.ts";
import type { AppEnv } from "../types.ts";

const chat = new Hono<AppEnv>();

// Errors of the Claude login pool that mean "nobody can answer right now":
// no login, a login that is no longer valid, every login at its limit, or a
// call that would be billed to an API key and is therefore refused. They are
// matched by name, and the text of the error never leaves the server.
const NO_LOGIN_ERRORS = new Set([
	"ClaudeAuthError",
	"ClaudeBillingError",
	"ClaudeLimitError",
]);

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
		if (!trustedApiMutation(c.req.raw.headers, c.req.url, process.env)) {
			return c.json({ error: "Forbidden origin" }, 403);
		}
		// Chat is off as a whole without a provider key. Answered before the
		// session and before any quota, so a client can hide the feature.
		if (!chatAvailable()) {
			return c.json(CHAT_UNAVAILABLE, 503);
		}
		const user = c.get("user") as {
			id: string;
			name?: string | null;
			email: string;
		} | null;

		if (!user) {
			return c.json({ error: "Unauthorized" }, 401);
		}

		// This route answers on a Claude subscription login. A server that
		// has none (production has none), or whose logins all rest at their
		// limit, cannot answer, and says so before a chat is taken from the
		// quota. Clients use the /ai stream instead.
		const { chatWithCatalog, claudeCapacity, claudeLoginAvailable } =
			await import("@updatenight/ai");
		if (!claudeLoginAvailable() || claudeCapacity() === 0) {
			return c.json(CHAT_UNAVAILABLE, 503);
		}

		const tier = await getUserTier(user.id);
		const orgId = await getOrCreatePersonalOrg(user.id, user.name, user.email);
		const allowed = await checkAndConsumeQuota(orgId, tier, "chat");

		if (!allowed) {
			return c.json({ error: "quota_exceeded", blurred: true }, 429);
		}

		const body = c.req.valid("json");

		const { Entry } = await connectedDb();

		let entries: Pick<Entry, "_id" | "name" | "tagline" | "kind" | "slug">[] =
			[];

		if (body.entryIds && body.entryIds.length > 0) {
			const rawEntries = await Entry.find(
				{ _id: { $in: body.entryIds }, status: "published" },
				{ _id: 1, name: 1, tagline: 1, kind: 1, slug: 1 }
			).lean();
			entries = rawEntries.map((e) => ({
				_id: String(e._id),
				name: e.name,
				tagline: e.tagline,
				kind: e.kind,
				slug: e.slug,
			}));
		} else {
			// Use recent published entries as catalog context
			const rawEntries = await Entry.find(
				{ status: "published" },
				{ _id: 1, name: 1, tagline: 1, kind: 1, slug: 1 }
			)
				.sort({ publishedAt: -1 })
				.limit(100)
				.lean();
			entries = rawEntries.map((e) => ({
				_id: String(e._id),
				name: e.name,
				tagline: e.tagline,
				kind: e.kind,
				slug: e.slug,
			}));
		}

		try {
			return c.json(await chatWithCatalog(body.query, entries));
		} catch (error) {
			if (error instanceof Error && NO_LOGIN_ERRORS.has(error.name)) {
				return c.json(CHAT_UNAVAILABLE, 503);
			}
			throw error;
		}
	}
);

export { chat };
