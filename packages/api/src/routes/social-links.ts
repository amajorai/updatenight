import type { SocialLinkOutcome } from "@updatenight/types/social-links";
import { type Context, Hono } from "hono";
import { z } from "zod";
import {
	admitSocialLinkWrite,
	PublicWriteLimitError,
} from "../lib/public-writes.ts";
import {
	completeMastodonLink,
	linkBlueskyAccount,
	mySocialLinks,
	requirePro,
	startMastodonLink,
	unlinkAccount,
} from "../lib/social-links/accounts.ts";
import type { SocialLinksConfig } from "../lib/social-links/config.ts";
import {
	type SocialLinksDeps,
	socialLinksDeps,
} from "../lib/social-links/deps.ts";
import { SocialLinkError } from "../lib/social-links/network.ts";
import { kickCrossPosts } from "../lib/social-links/server.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";
import { TOO_MANY_WRITES } from "./community-write-budget.ts";

export interface SocialLinkRouteDeps extends SocialLinksDeps {
	/** Counts one write against the member's budget. */
	admit: (userId: string) => Promise<void>;
	/** Starts sending what is due. */
	kick: () => void;
}

const defaultDeps: SocialLinkRouteDeps = {
	...socialLinksDeps,
	admit: admitSocialLinkWrite,
	kick: () => kickCrossPosts(),
};

const NOT_FOUND = { error: "Not found" } as const;
const BAD_BODY = { error: "Invalid request" } as const;

const blueskyBody = z.object({
	appPassword: z.string().min(1).max(200),
	identifier: z.string().trim().min(1).max(253),
});
const mastodonBody = z.object({ server: z.string().trim().min(1).max(320) });

interface Caller {
	config: SocialLinksConfig;
	userId: string;
}

/** The routes under /api/social-links; every one is a 404 while it is off. */
export function createSocialLinks(
	deps: SocialLinkRouteDeps = defaultDeps
): Hono<AppEnv> {
	const routes = new Hono<AppEnv>();

	routes.use("*", async (c, next) => {
		if (!deps.config()) {
			return c.json(NOT_FOUND, 404);
		}
		c.header("Cache-Control", "private, no-store");
		await next();
	});

	// A page visit coming back from a Mastodon server, so every end of it is
	// the account page and never a JSON error. In front of the sign-in check
	// for the same reason.
	routes.get("/mastodon/callback", async (c) => {
		const config = deps.config();
		const user = c.get("user");
		if (!config) {
			return c.json(NOT_FOUND, 404);
		}
		const back = (outcome: SocialLinkOutcome) =>
			c.redirect(`${config.siteUrl}/account?social=${outcome}`, 302);
		if (!user) {
			return back("expired");
		}
		const { code, error, state } = c.req.query();
		try {
			return back(
				await completeMastodonLink(
					user.id,
					{ code, error, state },
					config,
					deps
				)
			);
		} catch (failure) {
			const name = failure instanceof Error ? failure.name : "error";
			console.error(`[social-links] mastodon link failed: ${name}`);
			return back("failed");
		}
	});

	routes.use("*", requireUserMiddleware());

	/** Runs a write for the signed-in member, within their budget. */
	const write =
		(work: (c: Context<AppEnv>, caller: Caller) => Promise<Response>) =>
		async (c: Context<AppEnv>) => {
			const config = deps.config();
			const user = c.get("user");
			if (!(config && user)) {
				return c.json(NOT_FOUND, 404);
			}
			try {
				await deps.admit(user.id);
				return await work(c, { config, userId: user.id });
			} catch (error) {
				if (error instanceof PublicWriteLimitError) {
					return c.json(TOO_MANY_WRITES, 429);
				}
				if (error instanceof SocialLinkError) {
					return c.json({ error: error.message }, error.status);
				}
				throw error;
			}
		};

	routes.get("/me", async (c) => {
		const user = c.get("user");
		return user
			? c.json(await mySocialLinks(user.id, deps))
			: c.json(NOT_FOUND, 404);
	});

	routes.post(
		"/bluesky",
		write(async (c, { config, userId }) => {
			const body = blueskyBody.safeParse(await c.req.json().catch(() => null));
			if (!body.success) {
				return c.json(BAD_BODY, 400);
			}
			await linkBlueskyAccount(userId, body.data, config, deps);
			return c.json(await mySocialLinks(userId, deps), 201);
		})
	);

	routes.post(
		"/mastodon/start",
		write(async (c, { config, userId }) => {
			const body = mastodonBody.safeParse(await c.req.json().catch(() => null));
			if (!body.success) {
				return c.json(BAD_BODY, 400);
			}
			const url = await startMastodonLink(
				userId,
				body.data.server,
				config,
				deps
			);
			return c.json({ url });
		})
	);

	routes.delete(
		"/accounts/:id",
		write(async (c, { config, userId }) => {
			const result = await unlinkAccount(
				userId,
				c.req.param("id") ?? "",
				config,
				deps
			);
			return result ? c.json(result) : c.json(NOT_FOUND, 404);
		})
	);

	// Sends a failed copy again, or one whose outcome is unknown.
	routes.post(
		"/copies/:id/retry",
		write(async (c, { userId }) => {
			await requirePro(userId, deps);
			const store = await deps.store();
			if (
				!(await store.retryJob(userId, c.req.param("id") ?? "", deps.now()))
			) {
				return c.json(NOT_FOUND, 404);
			}
			deps.kick();
			return c.json(await mySocialLinks(userId, deps));
		})
	);

	// The member looked, and the copy with the unknown outcome is there.
	routes.post(
		"/copies/:id/sent",
		write(async (c, { userId }) => {
			const store = await deps.store();
			if (!(await store.settleJob(userId, c.req.param("id") ?? ""))) {
				return c.json(NOT_FOUND, 404);
			}
			return c.json(await mySocialLinks(userId, deps));
		})
	);

	return routes;
}

export const socialLinks: Hono<AppEnv> = createSocialLinks();
