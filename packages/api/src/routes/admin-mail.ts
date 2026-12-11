import type { AdminMailStore } from "@updatenight/db/admin-mail";
import { type Context, Hono } from "hono";
import { z } from "zod";
import {
	type MailConfig,
	parseOwnerEmails,
	readMailConfig,
} from "../lib/admin-mail/access.ts";
import {
	type CloudflareEmailClient,
	createCloudflareEmailClient,
} from "../lib/admin-mail/cloudflare.ts";
import {
	listMail,
	type MailContext,
	removeMail,
	saveMail,
} from "../lib/admin-mail/service.ts";
import { requireRoleMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

export const MAIL_NOT_CONFIGURED = {
	error: "Admin mail addresses are not configured on this server.",
	reason: "mail_not_configured",
} as const;

export interface AdminMailDeps {
	client(config: MailConfig): CloudflareEmailClient;
	/** The server settings the feature reads. */
	settings(): Promise<Record<string, string | undefined>>;
	store(): Promise<AdminMailStore>;
}

const defaultDeps: AdminMailDeps = {
	client: (config) => createCloudflareEmailClient(config),
	async settings() {
		const { env } = await import("@updatenight/env/server");
		return {
			CLOUDFLARE_EMAIL_ROUTING_TOKEN: env.CLOUDFLARE_EMAIL_ROUTING_TOKEN,
			CLOUDFLARE_ZONE_ID: env.CLOUDFLARE_ZONE_ID,
			CLOUDFLARE_ACCOUNT_ID: env.CLOUDFLARE_ACCOUNT_ID,
			MAIL_OWNER_EMAILS: env.MAIL_OWNER_EMAILS,
		};
	},
	async store() {
		const { mongoAdminMailStore } = await import("@updatenight/db/admin-mail");
		return mongoAdminMailStore();
	},
};

const saveBody = z.object({
	handle: z.string().max(200),
	destination: z.string().max(200),
});

/** The admin mail address routes, mounted at /api/admin/mail. */
export function createAdminMail(deps: AdminMailDeps = defaultDeps) {
	const route = new Hono<AppEnv>();

	async function mailContext(c: Context<AppEnv>): Promise<MailContext | null> {
		const settings = await deps.settings();
		const config = readMailConfig(settings);
		const user = c.get("user");
		if (!(config && user)) {
			return null;
		}
		return {
			actor: { id: user.id, email: user.email, role: user.role },
			client: deps.client(config),
			owners: parseOwnerEmails(settings.MAIL_OWNER_EMAILS),
			store: await deps.store(),
		};
	}

	// Before the role check, so the answer is the same for everybody while the
	// feature is off: it says the feature is off and nothing else.
	route.use("*", async (c, next) => {
		if (!readMailConfig(await deps.settings())) {
			return c.json(MAIL_NOT_CONFIGURED, 503);
		}
		await next();
	});
	route.use("*", requireRoleMiddleware("admin"));

	route.get("/status", (c) => c.json({ configured: true }));

	route.get("/", async (c) => {
		const ctx = await mailContext(c);
		return ctx ? c.json(await listMail(ctx)) : c.json(MAIL_NOT_CONFIGURED, 503);
	});

	route.put("/:userId", async (c) => {
		const ctx = await mailContext(c);
		if (!ctx) {
			return c.json(MAIL_NOT_CONFIGURED, 503);
		}
		const parsed = saveBody.safeParse(await c.req.json().catch(() => null));
		if (!parsed.success) {
			return c.json({ error: "Enter a handle and an address." }, 400);
		}
		const result = await saveMail(ctx, c.req.param("userId"), parsed.data);
		return result.ok
			? c.json(result.value)
			: c.json({ error: result.error }, result.status);
	});

	route.delete("/:userId", async (c) => {
		const ctx = await mailContext(c);
		if (!ctx) {
			return c.json(MAIL_NOT_CONFIGURED, 503);
		}
		const result = await removeMail(ctx, c.req.param("userId"));
		return result.ok
			? c.json({ ok: true })
			: c.json({ error: result.error }, result.status);
	});

	return route;
}

export const adminMail = createAdminMail();
