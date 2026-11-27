import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import {
	getOrCreatePersonalOrg,
	getQuotaUsage,
	getUserTier,
} from "../lib/quota.ts";
import type { SubscriptionAccess } from "../lib/subscription-access.ts";
import { isSubscriptionCurrentlyActive } from "../lib/subscription-access.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const billing = new Hono<AppEnv>();
const checkoutInputSchema = z
	.object({
		tier: z.enum(["pro", "studio", "lifetime"]),
		period: z.enum(["monthly", "yearly"]).default("yearly"),
	})
	.superRefine(({ tier, period }, context) => {
		if (tier === "lifetime" && period !== "yearly") {
			context.addIssue({
				code: "custom",
				message: "Lifetime access is a one-time purchase.",
				path: ["period"],
			});
		}
	});

// Webhook must be unauthenticated — Polar calls it directly
billing.post("/webhook", async (c) => {
	const secret = process.env.POLAR_WEBHOOK_SECRET ?? "";
	const body = await c.req.text();
	if (!secret) {
		// Fail closed: an unconfigured secret never reaches the payment handler.
		return c.json({ error: "Invalid signature" }, 400);
	}

	const { handleWebhook, validatePolarWebhook } = await import(
		"@updatenight/payments"
	);
	try {
		// Rejects missing, malformed, tampered and stale Standard Webhooks
		// headers before any billing or database access.
		validatePolarWebhook(
			body,
			Object.fromEntries(c.req.raw.headers.entries()),
			secret
		);
	} catch {
		return c.json({ error: "Invalid signature" }, 400);
	}

	try {
		// handleWebhook verifies the raw body again before it writes.
		await handleWebhook(
			new Request(c.req.url, {
				method: "POST",
				body,
				headers: c.req.raw.headers,
			})
		);
	} catch {
		return c.json({ error: "Webhook rejected" }, 400);
	}
	return c.json({ ok: true });
});

billing.get("/lifetime", async (c) => {
	const { Subscription } = await import("@updatenight/db");
	const count = await Subscription.countDocuments({
		tier: "lifetime",
		status: "active",
	});
	const limit = 500;
	return c.json({ count, limit, remaining: Math.max(0, limit - count) });
});

// Public: the running Black Friday or Cyber Monday deal, for banners. The
// answer holds only what the pricing page prints; checkout applies the
// discount on the server from the product, never from this response.
billing.get("/deal", async (c) => {
	const { getSeasonalOffer } = await import("@updatenight/payments");
	c.header("Cache-Control", "public, max-age=300");
	return c.json({ deal: getSeasonalOffer() });
});

billing.use("*", requireUserMiddleware());

billing.post(
	"/checkout",
	zValidator("json", checkoutInputSchema),
	async (c) => {
		const user = c.get("user") as { id: string };
		const body = c.req.valid("json");
		try {
			const { createCheckout } = await import("@updatenight/payments");
			const result = await createCheckout(user.id, body.tier, body.period);
			return c.json(result);
		} catch (err) {
			return c.json(
				{ error: err instanceof Error ? err.message : "Checkout failed" },
				400
			);
		}
	}
);

billing.post("/project-pack/checkout", async (c) => {
	const user = c.get("user") as { id: string };
	try {
		const { Subscription } = await import("@updatenight/db");
		const subscription = (await Subscription.findOne({
			userId: user.id,
		}).lean()) as {
			tier?: string;
			status?: string;
			expiresAt?: Date | string | null;
			currentPeriodEnd?: Date | string | null;
		} | null;
		if (
			subscription?.tier !== "free" &&
			isSubscriptionCurrentlyActive(subscription)
		) {
			return c.json(
				{ error: "Project Pack is only available to free accounts." },
				409
			);
		}

		const { createProjectPackCheckout } = await import("@updatenight/payments");
		return c.json(await createProjectPackCheckout(user.id));
	} catch (err) {
		return c.json(
			{ error: err instanceof Error ? err.message : "Checkout failed" },
			400
		);
	}
});

billing.get("/subscription", async (c) => {
	const user = c.get("user") as { id: string };
	const { Subscription } = await import("@updatenight/db");
	const sub = await Subscription.findOne({
		userId: user.id,
	}).lean<SubscriptionAccess | null>();
	if (sub?.status === "active" && !isSubscriptionCurrentlyActive(sub)) {
		return c.json({ tier: "free", status: "expired" });
	}
	return c.json(sub ?? { tier: "free", status: "active" });
});

billing.get("/usage", async (c) => {
	const user = c.get("user") as {
		email: string;
		id: string;
		name?: string | null;
	};
	const tier = await getUserTier(user.id);
	const orgId = await getOrCreatePersonalOrg(
		user.id,
		user.name ?? null,
		user.email
	);
	return c.json(await getQuotaUsage(orgId, tier));
});

export { billing };
