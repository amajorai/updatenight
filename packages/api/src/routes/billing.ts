import { Hono } from "hono";
import { requireUserMiddleware } from "../middleware/auth.ts";
import type { AppEnv } from "../types.ts";

const billing = new Hono<AppEnv>();

// Webhook must be unauthenticated — Polar calls it directly
billing.post("/webhook", async (c) => {
	const signature = c.req.header("polar-signature") ?? "";
	const secret = process.env.POLAR_WEBHOOK_SECRET ?? "";

	const body = await c.req.text();

	try {
		const crypto = await import("node:crypto");
		const hmac = crypto.createHmac("sha256", secret);
		hmac.update(body);
		const digest = `sha256=${hmac.digest("hex")}`;

		if (signature && secret && signature !== digest) {
			return c.json({ error: "Invalid signature" }, 400);
		}
	} catch {
		// Skip signature check if crypto fails
	}

	const { handleWebhook } = await import("@updatenight/payments");
	await handleWebhook(
		new Request(c.req.url, { method: "POST", body, headers: c.req.raw.headers })
	);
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
