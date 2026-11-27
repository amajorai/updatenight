import { PURCHASABLE_TIERS } from "@updatenight/config";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import {
	foundingLifetimeSeats,
	LIFETIME_SOLD_OUT,
} from "../lib/lifetime-seats.ts";
import type { AppEnv } from "../types.ts";

// The checkout endpoint of the Polar plugin of Better Auth (`/auth/checkout`)
// takes far more from the request than this site sells: any product id of the
// Polar organization, a discount id, free-form metadata that the billing
// webhook later reads, trial settings and a redirect target. This guard lets
// one shape through: a plan that is for sale, named by its slug. Everything
// else is refused before the plugin sees it. Lifetime is held to the founding
// seat cap here too, as in POST /billing/checkout.
const planCheckoutInput = z
	.object({
		slug: z.enum(PURCHASABLE_TIERS),
		redirect: z.boolean().optional(),
	})
	.strict();

/** True for any auth path whose last segment is `checkout`. */
export function isPlanCheckoutPath(pathname: string): boolean {
	const last = pathname.split("/").filter(Boolean).at(-1);
	if (last === undefined) {
		return false;
	}
	let decoded = last;
	try {
		decoded = decodeURIComponent(last);
	} catch {
		// A segment that cannot be decoded is compared as it is.
	}
	return decoded.toLowerCase() === "checkout";
}

export function planCheckoutGuard(
	options: { lifetimeSeatsLeft?: () => Promise<number> } = {}
) {
	const lifetimeSeatsLeft =
		options.lifetimeSeatsLeft ??
		(async () => (await foundingLifetimeSeats()).remaining);
	return createMiddleware<AppEnv>(async (c, next) => {
		if (!isPlanCheckoutPath(new URL(c.req.url).pathname)) {
			await next();
			return;
		}
		let body: unknown;
		try {
			// A copy is read, so the auth handler still gets the body.
			body = await c.req.raw.clone().json();
		} catch {
			return c.json({ error: "Invalid checkout request" }, 400);
		}
		const input = planCheckoutInput.safeParse(body);
		if (!input.success) {
			return c.json(
				{
					error:
						"Checkout takes a plan slug only. Use POST /api/billing/checkout.",
				},
				400
			);
		}
		if (input.data.slug === "lifetime" && (await lifetimeSeatsLeft()) <= 0) {
			return c.json(LIFETIME_SOLD_OUT, 409);
		}
		await next();
	});
}
