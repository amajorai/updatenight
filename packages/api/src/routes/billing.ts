import { zValidator } from "@hono/zod-validator";
import { PURCHASABLE_TIERS } from "@updatenight/config";
import { Hono } from "hono";
import { z } from "zod";
import {
	foundingLifetimeSeats,
	LIFETIME_SOLD_OUT,
} from "../lib/lifetime-seats.ts";
import { holdsPlanAlready, PLAN_ALREADY_ACTIVE } from "../lib/plan-held.ts";
import { noteBillingEvent } from "../lib/pro-discord/server.ts";
import {
	getOrCreatePersonalOrg,
	getQuotaUsage,
	getUserTier,
} from "../lib/quota.ts";
import type { SubscriptionAccess } from "../lib/subscription-access.ts";
import {
	isSubscriptionCurrentlyActive,
	tierOfSubscription,
} from "../lib/subscription-access.ts";
import { requireUserMiddleware } from "../middleware/guards.ts";
import type { AppEnv } from "../types.ts";

const billing = new Hono<AppEnv>();
// Only the plans that are for sale. Studio, Team and the Project Pack cannot
// be checked out, and nothing else in the body is read: no product id, no
// price and no discount.
const checkoutInputSchema = z
	.object({
		tier: z.enum(PURCHASABLE_TIERS),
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

/** The kind of a signed event, such as order.paid, for the log. */
function eventTypeOf(body: string): string {
	try {
		const { type } = JSON.parse(body) as { type?: unknown };
		return typeof type === "string" ? type.slice(0, 60) : "unknown event";
	} catch {
		return "unknown event";
	}
}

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
	} catch (error) {
		// The message can name an account, so only the kinds are logged. Polar
		// sends the event again after this answer.
		const name = error instanceof Error ? error.name : typeof error;
		console.error(`[billing] webhook failed: ${eventTypeOf(body)}: ${name}`);
		return c.json({ error: "Webhook rejected" }, 400);
	}
	// The place in the Discord group follows the plan that is now stored.
	await noteBillingEvent(body);
	return c.json({ ok: true });
});

billing.get("/lifetime", async (c) => c.json(await foundingLifetimeSeats()));

const DEAL_CACHE_SECONDS = 300;

/**
 * How long a deal answer may be cached: five minutes, or less when the deal
 * ends sooner, so no cache hands out a deal past its end.
 */
export function dealCacheSeconds(
	deal: { endsAt: string } | null,
	now: number = Date.now()
): number {
	if (!deal) {
		return DEAL_CACHE_SECONDS;
	}
	const left = Math.floor((new Date(deal.endsAt).getTime() - now) / 1000);
	if (Number.isNaN(left)) {
		return 0;
	}
	return Math.min(DEAL_CACHE_SECONDS, Math.max(0, left));
}

// Public: the running Black Friday or Cyber Monday deal, for banners. The
// answer holds only what the pricing page prints; checkout applies the
// discount on the server from the product, never from this response.
billing.get("/deal", async (c) => {
	const { getSeasonalOffer } = await import("@updatenight/payments");
	const deal = getSeasonalOffer();
	c.header("Cache-Control", `public, max-age=${dealCacheSeconds(deal)}`);
	return c.json({ deal });
});

billing.use("*", requireUserMiddleware());

billing.post(
	"/checkout",
	zValidator("json", checkoutInputSchema),
	async (c) => {
		const user = c.get("user") as { id: string };
		const body = c.req.valid("json");
		const {
			CheckoutNotAvailableError,
			CheckoutNotConfiguredError,
			createCheckout,
		} = await import("@updatenight/payments");
		try {
			// The page can be older than the plan: nobody pays for a plan twice.
			if (await holdsPlanAlready(user.id, body.tier)) {
				return c.json(PLAN_ALREADY_ACTIVE, 409);
			}
			// The founding seats are counted on the server, not only shown.
			if (
				body.tier === "lifetime" &&
				(await foundingLifetimeSeats()).remaining === 0
			) {
				return c.json(LIFETIME_SOLD_OUT, 409);
			}
			const result = await createCheckout(user.id, body.tier, body.period);
			return c.json(result);
		} catch (err) {
			if (err instanceof CheckoutNotConfiguredError) {
				return c.json(
					{
						error: "Checkout is not configured for this plan.",
						reason: "not_configured",
					},
					503
				);
			}
			if (err instanceof CheckoutNotAvailableError) {
				return c.json({ error: err.message }, 400);
			}
			// What Polar or the database said stays here: it can name accounts.
			const name = err instanceof Error ? err.name : typeof err;
			console.error(`[billing] checkout failed: ${name}`);
			return c.json({ error: "Checkout failed" }, 502);
		}
	}
);

billing.get("/subscription", async (c) => {
	const user = c.get("user") as { id: string };
	const { Subscription } = await import("@updatenight/db");
	const sub = await Subscription.findOne({
		userId: user.id,
	}).lean<SubscriptionAccess | null>();
	if (sub?.status === "active" && !isSubscriptionCurrentlyActive(sub)) {
		return c.json({ tier: "free", status: "expired" });
	}
	// The plan they have now. An ended subscription keeps its old plan name in
	// the database, and a name this code does not know gives the free plan.
	// A plan with a declined payment still runs at the payment service, so it
	// keeps its name: the member has to manage it, not buy a second one.
	const ended =
		tierOfSubscription(sub) === "free" && sub?.status !== "past_due";
	if (!sub || ended) {
		return c.json({ tier: "free", status: sub?.status ?? "active" });
	}
	return c.json(sub);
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
