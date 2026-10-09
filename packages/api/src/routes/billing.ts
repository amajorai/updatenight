import { Hono } from "hono";
import { requireUserMiddleware } from "../middleware/auth.ts";
import type { AppEnv } from "../types.ts";

const billing = new Hono<AppEnv>();

// Webhook must be unauthenticated — Polar calls it directly
billing.post("/webhook", async (c) => {
	if (!process.env.POLAR_WEBHOOK_SECRET) {
		return c.json({ error: "Webhook unavailable" }, 503);
	}
	if (
		!["webhook-id", "webhook-timestamp", "webhook-signature"].every((name) =>
			c.req.header(name)
		)
	) {
		return c.json({ error: "Invalid signature" }, 400);
	}
	const { handleWebhook } = await import("@updatenight/payments");
	try {
		await handleWebhook(c.req.raw);
	} catch {
		return c.json({ error: "Webhook rejected" }, 400);
	}
	return c.json({ ok: true });
});

billing.use("*", requireUserMiddleware());

billing.post("/checkout", async (c) => {
	const user = c.get("user") as { id: string };
	const body = (await c.req.json()) as { tier: string; period?: string };
	try {
		const { createCheckout } = await import("@updatenight/payments");
		const result = await createCheckout(
			user.id,
			body.tier as import("@updatenight/types").Tier,
			(body.period ?? "yearly") as "monthly" | "yearly"
		);
		return c.json(result);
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
	const sub = await Subscription.findOne({ userId: user.id }).lean();
	return c.json(sub ?? { tier: "free", status: "active" });
});

export { billing };
