import { TREG_SOCIAL_PLATFORMS } from "@updatenight/db";
import { Hono } from "hono";
import { z } from "zod";
import {
	defaultProDiscordDeps,
	type ProDiscordDeps,
	revokeAdminProDiscordInvite,
	summarizeProDiscordConfig,
} from "../lib/discord/pro-group.ts";
import { TregApiError } from "../lib/treg/client.ts";
import {
	completeAdminTregPairing,
	defaultTregServiceDeps,
	deleteAdminSocialAccount,
	disconnectAdminTreg,
	dispatchAdminSocialPost,
	getAdminSocialsStatus,
	saveAdminTregToken,
	selectAdminTregOrg,
	startAdminSocialOAuth,
	startAdminTregEmail,
	startAdminTregPairing,
	type TregServiceDeps,
	upsertAdminSocialAccount,
	verifyAdminTregEmail,
} from "../lib/treg/service.ts";
import { requireRoleMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const platformEnum = z.enum(TREG_SOCIAL_PLATFORMS);

const pairingStartSchema = z.object({
	baseUrl: z.string().url().optional(),
});

const pairingCompleteSchema = z.object({
	loginId: z.string().min(4).max(200),
});

const emailStartSchema = z.object({
	email: z.string().email().max(200),
	baseUrl: z.string().url().optional(),
});

const emailVerifySchema = z.object({
	email: z.string().email().max(200),
	code: z.string().min(4).max(32),
	baseUrl: z.string().url().optional(),
});

const tokenSaveSchema = z.object({
	token: z.string().min(6).max(500),
	orgSlug: z.string().max(120).optional(),
	baseUrl: z.string().url().optional(),
});

const orgSelectSchema = z.object({
	orgSlug: z.string().min(1).max(120),
	orgName: z.string().max(160).optional(),
});

const oauthStartSchema = z.object({
	platform: platformEnum,
	name: z.string().max(120).optional(),
});

const accountUpsertSchema = z.object({
	platform: platformEnum,
	label: z.string().min(1).max(100),
	handle: z.string().max(120).optional(),
	tregConnectionId: z.number().int().positive().nullable().optional(),
	resourceRef: z.string().max(200).optional(),
	enabled: z.boolean().optional(),
	defaultSuffix: z.string().max(200).optional(),
	maxLength: z.number().int().min(40).max(5000).optional(),
});

const postDispatchSchema = z.object({
	text: z.string().min(1).max(5000),
	accountIds: z.array(z.string().min(1).max(80)).min(1).max(20),
	linkUrl: z.string().url().max(500).optional().or(z.literal("")),
	mediaUrl: z.string().url().max(500).optional().or(z.literal("")),
});

export interface AdminSocialsRouteDeps {
	discord: Pick<ProDiscordDeps, "api" | "settings" | "store">;
	treg: TregServiceDeps;
}

function handleError(error: unknown): { message: string; status: 400 | 502 } {
	if (error instanceof TregApiError) {
		const status = error.status >= 500 ? 502 : 400;
		return { status, message: error.message };
	}
	return {
		status: 400,
		message: error instanceof Error ? error.message : "Request failed.",
	};
}

export function createAdminSocials(
	deps: AdminSocialsRouteDeps = {
		treg: defaultTregServiceDeps(),
		discord: defaultProDiscordDeps(),
	}
) {
	const route = new Hono<AppEnv>();
	route.use("*", requireRoleMiddleware("admin"));

	route.get("/", async (c) => {
		const status = await getAdminSocialsStatus(deps.treg);
		return c.json(status);
	});

	route.post("/auth/pairing/start", async (c) => {
		const user = c.get("user") as { id: string };
		const raw = await c.req.json().catch(() => ({}));
		const parsed = pairingStartSchema.safeParse(raw);
		if (!parsed.success) {
			return c.json({ error: "Enter a valid Treg URL." }, 400);
		}
		try {
			const result = await startAdminTregPairing(
				deps.treg,
				user.id,
				parsed.data.baseUrl
			);
			return c.json(result);
		} catch (error) {
			const { status, message } = handleError(error);
			return c.json({ error: message }, status);
		}
	});

	route.post("/auth/pairing/complete", async (c) => {
		const user = c.get("user") as { id: string };
		const parsed = pairingCompleteSchema.safeParse(
			await c.req.json().catch(() => null)
		);
		if (!parsed.success) {
			return c.json({ error: "Missing sign-in session." }, 400);
		}
		try {
			const result = await completeAdminTregPairing(
				deps.treg,
				user.id,
				parsed.data.loginId
			);
			return c.json(result);
		} catch (error) {
			const { status, message } = handleError(error);
			return c.json({ error: message }, status);
		}
	});

	route.post("/auth/email/start", async (c) => {
		const parsed = emailStartSchema.safeParse(
			await c.req.json().catch(() => null)
		);
		if (!parsed.success) {
			return c.json({ error: "Enter a valid email address." }, 400);
		}
		try {
			return c.json(
				await startAdminTregEmail(
					deps.treg,
					parsed.data.email,
					parsed.data.baseUrl
				)
			);
		} catch (error) {
			const { status, message } = handleError(error);
			return c.json({ error: message }, status);
		}
	});

	route.post("/auth/email/verify", async (c) => {
		const user = c.get("user") as { id: string };
		const parsed = emailVerifySchema.safeParse(
			await c.req.json().catch(() => null)
		);
		if (!parsed.success) {
			return c.json({ error: "Enter your email and 6-digit code." }, 400);
		}
		try {
			return c.json(
				await verifyAdminTregEmail(deps.treg, user.id, parsed.data)
			);
		} catch (error) {
			const { status, message } = handleError(error);
			return c.json({ error: message }, status);
		}
	});

	route.post("/auth/token", async (c) => {
		const user = c.get("user") as { id: string };
		const parsed = tokenSaveSchema.safeParse(
			await c.req.json().catch(() => null)
		);
		if (!parsed.success) {
			return c.json({ error: "Paste a valid Treg token." }, 400);
		}
		try {
			return c.json(await saveAdminTregToken(deps.treg, user.id, parsed.data));
		} catch (error) {
			const { status, message } = handleError(error);
			return c.json({ error: message }, status);
		}
	});

	route.patch("/org", async (c) => {
		const user = c.get("user") as { id: string };
		const parsed = orgSelectSchema.safeParse(
			await c.req.json().catch(() => null)
		);
		if (!parsed.success) {
			return c.json({ error: "Select a Treg team." }, 400);
		}
		await selectAdminTregOrg(
			deps.treg,
			user.id,
			parsed.data.orgSlug,
			parsed.data.orgName
		);
		return c.json({ ok: true });
	});

	route.delete("/auth", async (c) => {
		const user = c.get("user") as { id: string };
		await disconnectAdminTreg(deps.treg, user.id);
		return c.json({ ok: true });
	});

	route.post("/oauth/start", async (c) => {
		const parsed = oauthStartSchema.safeParse(
			await c.req.json().catch(() => null)
		);
		if (!parsed.success) {
			return c.json({ error: "Choose a supported platform." }, 400);
		}
		try {
			return c.json(
				await startAdminSocialOAuth(
					deps.treg,
					parsed.data.platform,
					parsed.data.name
				)
			);
		} catch (error) {
			const { status, message } = handleError(error);
			return c.json({ error: message }, status);
		}
	});

	route.post("/accounts", async (c) => {
		const user = c.get("user") as { id: string };
		const parsed = accountUpsertSchema.safeParse(
			await c.req.json().catch(() => null)
		);
		if (!parsed.success) {
			return c.json({ error: "Enter a platform and account label." }, 400);
		}
		const account = await upsertAdminSocialAccount(
			deps.treg,
			user.id,
			parsed.data
		);
		return c.json({ account }, 201);
	});

	route.patch("/accounts/:accountId", async (c) => {
		const user = c.get("user") as { id: string };
		const parsed = accountUpsertSchema.safeParse(
			await c.req.json().catch(() => null)
		);
		if (!parsed.success) {
			return c.json({ error: "Invalid account settings." }, 400);
		}
		const account = await upsertAdminSocialAccount(deps.treg, user.id, {
			...parsed.data,
			id: c.req.param("accountId"),
		});
		return c.json({ account });
	});

	route.delete("/accounts/:accountId", async (c) => {
		const user = c.get("user") as { id: string };
		const deleted = await deleteAdminSocialAccount(
			deps.treg,
			user.id,
			c.req.param("accountId")
		);
		if (!deleted) {
			return c.json({ error: "Account not found." }, 404);
		}
		return c.json({ ok: true });
	});

	route.post("/post", async (c) => {
		const user = c.get("user") as { id: string };
		const parsed = postDispatchSchema.safeParse(
			await c.req.json().catch(() => null)
		);
		if (!parsed.success) {
			return c.json(
				{ error: "Write a post and select at least one account." },
				400
			);
		}
		try {
			const dispatch = await dispatchAdminSocialPost(deps.treg, user.id, {
				text: parsed.data.text,
				accountIds: parsed.data.accountIds,
				linkUrl: parsed.data.linkUrl || null,
				mediaUrl: parsed.data.mediaUrl || null,
			});
			return c.json({ dispatch });
		} catch (error) {
			const { status, message } = handleError(error);
			return c.json({ error: message }, status);
		}
	});

	// Admin status for Pro private Discord group automated invites (#137).
	route.get("/discord", async (c) => {
		const [settings, store] = await Promise.all([
			deps.discord.settings(),
			deps.discord.store(),
		]);
		const config = summarizeProDiscordConfig(settings);
		const invites = await store.listRecent(20);
		return c.json({
			config,
			invites: invites.map((inv) => ({
				id: inv.id,
				userId: inv.userId,
				code: inv.code,
				status: inv.status,
				expiresAt: inv.expiresAt.toISOString(),
				createdAt: inv.createdAt.toISOString(),
			})),
		});
	});

	route.delete("/discord/invites/:code", async (c) => {
		const code = c.req.param("code").trim();
		if (!/^[A-Za-z0-9_-]{2,64}$/.test(code)) {
			return c.json({ error: "Invalid invite code." }, 400);
		}
		const revoked = await revokeAdminProDiscordInvite(deps.discord, code);
		if (!revoked) {
			return c.json({ error: "Invite not found." }, 404);
		}
		return c.json({ ok: true });
	});

	return route;
}

export const adminSocials = createAdminSocials();
