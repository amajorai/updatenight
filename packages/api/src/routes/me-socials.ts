import { PRO_SOCIAL_PLATFORMS } from "@updatenight/db";
import { Hono } from "hono";
import { z } from "zod";
import {
	connectProDirectAccount,
	defaultProSocialsDeps,
	disconnectProSocialAccount,
	getProSocialsOverview,
	PRO_TREG_PLATFORMS,
	ProSocialError,
	type ProSocialsDeps,
	startProTregConnect,
	syncProTregAccounts,
	updateProSocialPreferences,
} from "../lib/socials/cross-post.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const tregConnectSchema = z.object({
	platform: z.enum(PRO_TREG_PLATFORMS),
});

const directConnectSchema = z.discriminatedUnion("platform", [
	z.object({
		platform: z.literal("bluesky"),
		identifier: z.string().min(2).max(200),
		appPassword: z.string().min(4).max(200),
		pdsUrl: z.string().url().max(200).optional().or(z.literal("")),
	}),
	z.object({
		platform: z.literal("mastodon"),
		instanceUrl: z.string().url().max(200),
		accessToken: z.string().min(8).max(400),
	}),
]);

const prefsSchema = z.object({
	autoCrossPost: z.boolean().optional(),
	includePostLink: z.boolean().optional(),
	resourceRef: z.string().max(200).optional(),
});

const platformParamSchema = z.enum(PRO_SOCIAL_PLATFORMS);

function errorResponse(error: unknown): {
	body: { error: string; reason?: string };
	status: 400 | 403 | 404 | 502 | 503;
} {
	if (error instanceof ProSocialError) {
		const status =
			error.status === 403 ||
			error.status === 404 ||
			error.status === 502 ||
			error.status === 503
				? error.status
				: 400;
		return { status, body: { error: error.message, reason: error.reason } };
	}
	return {
		status: 400,
		body: {
			error: error instanceof Error ? error.message : "Request failed.",
		},
	};
}

export function createMeSocials(
	deps: ProSocialsDeps = defaultProSocialsDeps()
) {
	const route = new Hono<AppEnv>();
	route.use("*", requireUserMiddleware());

	route.get("/", async (c) => {
		const user = c.get("user") as { id: string };
		const overview = await getProSocialsOverview(deps, user.id);
		return c.json(overview);
	});

	route.post("/connect/treg", async (c) => {
		const user = c.get("user") as { id: string; name?: string | null };
		const parsed = tregConnectSchema.safeParse(
			await c.req.json().catch(() => null)
		);
		if (!parsed.success) {
			return c.json({ error: "Choose X, LinkedIn, or Facebook." }, 400);
		}
		try {
			const res = await startProTregConnect(
				deps,
				user.id,
				parsed.data.platform,
				user.name ?? undefined
			);
			return c.json(res);
		} catch (error) {
			const out = errorResponse(error);
			return c.json(out.body, out.status);
		}
	});

	route.post("/sync-treg", async (c) => {
		const user = c.get("user") as { id: string };
		try {
			const accounts = await syncProTregAccounts(deps, user.id);
			return c.json({ accounts });
		} catch (error) {
			const out = errorResponse(error);
			return c.json(out.body, out.status);
		}
	});

	route.post("/connect/direct", async (c) => {
		const user = c.get("user") as { id: string };
		const parsed = directConnectSchema.safeParse(
			await c.req.json().catch(() => null)
		);
		if (!parsed.success) {
			return c.json(
				{ error: "Enter valid Bluesky or Mastodon credentials." },
				400
			);
		}
		try {
			const account = await connectProDirectAccount(
				deps,
				user.id,
				parsed.data.platform === "bluesky"
					? {
							platform: "bluesky",
							identifier: parsed.data.identifier,
							appPassword: parsed.data.appPassword,
							pdsUrl: parsed.data.pdsUrl || undefined,
						}
					: {
							platform: "mastodon",
							instanceUrl: parsed.data.instanceUrl,
							accessToken: parsed.data.accessToken,
						}
			);
			return c.json({ account }, 201);
		} catch (error) {
			const out = errorResponse(error);
			return c.json(out.body, out.status);
		}
	});

	route.patch("/:platform", async (c) => {
		const user = c.get("user") as { id: string };
		const platformParsed = platformParamSchema.safeParse(
			c.req.param("platform")
		);
		if (!platformParsed.success) {
			return c.json({ error: "Unknown social platform." }, 400);
		}
		const bodyParsed = prefsSchema.safeParse(
			await c.req.json().catch(() => null)
		);
		if (!bodyParsed.success) {
			return c.json({ error: "Invalid cross-post preferences." }, 400);
		}
		try {
			const account = await updateProSocialPreferences(
				deps,
				user.id,
				platformParsed.data,
				bodyParsed.data
			);
			return c.json({ account });
		} catch (error) {
			const out = errorResponse(error);
			return c.json(out.body, out.status);
		}
	});

	route.delete("/:platform", async (c) => {
		const user = c.get("user") as { id: string };
		const platformParsed = platformParamSchema.safeParse(
			c.req.param("platform")
		);
		if (!platformParsed.success) {
			return c.json({ error: "Unknown social platform." }, 400);
		}
		const removed = await disconnectProSocialAccount(
			deps,
			user.id,
			platformParsed.data
		);
		if (!removed) {
			return c.json({ error: "Account not linked." }, 404);
		}
		return c.json({ ok: true });
	});

	return route;
}

export const meSocials = createMeSocials();
